// Deflate, started in the middle. A .gz file is one long chain: each piece may copy from the 32 KB before it. Jump into
// the middle and those 32 KB are missing. This decoder finds where a block starts, then decodes with a stand-in for each
// missing byte: output symbols 0-255 are real bytes, 256+k means "whatever byte k of the missing 32 KB was".
#pragma once
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
typedef uint16_t Sym;
enum { WIN = 32768, FAST = 11 };
typedef struct {
  const uint8_t* p;
  uint64_t bit, end;  // position and length, in bits
} Bits;
static inline uint64_t peek(Bits* b) {  // at least 56 valid bits; the buffer has 8 spare bytes at its end
  uint64_t v;
  memcpy(&v, b->p + (b->bit >> 3), 8);
  return v >> (b->bit & 7);
}
static inline uint32_t take(Bits* b, int n) {
  uint32_t v = peek(b) & ((1u << n) - 1);
  b->bit += n;
  return v;
}
typedef struct {
  uint16_t fast[1 << FAST];  // symbol << 4 | length, 0 when longer than FAST bits
  uint16_t count[16], sym[288];
} Huff;
// 0 when the lengths make a complete code (or `loose` and there is at most one code)
static int build(Huff* h, const uint8_t* len, int n, int loose) {
  uint16_t off[16];
  memset(h->count, 0, sizeof h->count);
  for (int i = 0; i < n; i++) h->count[len[i]]++;
  int used = n - h->count[0], left = 1;
  h->count[0] = 0;
  for (int l = 1; l < 16; l++) {
    left = left * 2 - h->count[l];
    if (left < 0) return -1;
  }
  if (left && !(loose && used <= 1)) return -1;
  off[1] = 0;
  for (int l = 1; l < 15; l++) off[l + 1] = off[l] + h->count[l];
  for (int i = 0; i < n; i++)
    if (len[i]) h->sym[off[len[i]]++] = i;
  memset(h->fast, 0, sizeof h->fast);
  int code = 0, k = 0;
  for (int l = 1; l <= FAST; l++, code <<= 1)
    for (int i = 0; i < h->count[l]; i++, code++, k++) {
      int r = 0;
      for (int j = 0; j < l; j++) r |= ((code >> j) & 1) << (l - 1 - j);
      for (; r < 1 << FAST; r += 1 << l) h->fast[r] = h->sym[k] << 4 | l;
    }
  return 0;
}
static inline int decode(Bits* b, const Huff* h) {
  uint64_t v = peek(b);
  uint16_t f = h->fast[v & ((1 << FAST) - 1)];
  if (f) {
    b->bit += f & 15;
    return f >> 4;
  }
  int code = 0, first = 0, idx = 0;
  for (int l = 1; l < 16; l++, v >>= 1) {
    code |= v & 1;
    int c = h->count[l];
    if (code - c < first) {
      b->bit += l;
      return h->sym[idx + code - first];
    }
    idx += c;
    first = (first + c) << 1;
    code <<= 1;
  }
  return -1;
}
static const uint16_t LB[29] = {3,  4,  5,  6,  7,  8,  9,  10, 11,  13,  15,  17,  19,  23, 27,
                                31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258},
                      DB[30] = {1,   2,   3,   4,   5,   7,    9,    13,   17,   25,   33,   49,   65,    97,    129,
                                193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577};
static const uint8_t LX[29] = {0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0},
                     DX[30] = {0, 0, 0, 0, 1, 1, 2, 2,  3,  3,  4,  4,  5,  5,  6,
                               6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13};
// Reads a dynamic block's two code tables. 0 when they make sense.
static int tables(Bits* b, Huff* lit, Huff* dst) {
  static const uint8_t ord[19] = {16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15};
  int nl = take(b, 5) + 257, nd = take(b, 5) + 1, nc = take(b, 4) + 4;
  if (nl > 286 || nd > 30) return -1;
  uint8_t len[320] = {0};
  static _Thread_local Huff pre;
  for (int i = 0; i < nc; i++) len[ord[i]] = take(b, 3);
  int left = 128;
  for (int i = 0; i < 19; i++)
    if (len[i]) left -= 128 >> len[i];
  if (left) return -1;
  if (build(&pre, len, 19, 0)) return -1;
  memset(len, 0, sizeof len);
  for (int i = 0; i < nl + nd;) {
    int s = decode(b, &pre);
    if (s < 0) return -1;
    if (s < 16) {
      len[i++] = s;
      continue;
    }
    int v = 0, r;
    if (s == 16) {
      if (!i) return -1;
      v = len[i - 1];
      r = 3 + take(b, 2);
    } else
      r = s == 17 ? 3 + take(b, 3) : 11 + take(b, 7);
    if (i + r > nl + nd) return -1;
    while (r--) len[i++] = v;
  }
  if (!len[256] || build(lit, len, nl, 0) || build(dst, len + nl, nd, 1)) return -1;
  return 0;
}
// Decodes one block onto out[n..]; out[0..WIN) must already hold the window. Returns the new n, -1 when broken,
// -2 when the input or the room ran out (bit position is then put back to the block's start).
static int64_t block(Bits* b, Sym* out, int64_t n, int64_t room, int* last) {
  static _Thread_local Huff L, D;
  uint64_t at = b->bit;
  if (at + 4096 * 8 > b->end) return -2;
  *last = take(b, 1);
  int ty = take(b, 2);
  if (ty == 3) return -1;
  if (ty == 0) {
    b->bit = (b->bit + 7) & ~7ull;
    uint32_t a = take(b, 16), c = take(b, 16);
    if ((a ^ c) != 0xffff) return -1;
    if (b->bit + a * 8ull > b->end || n + a > room) {
      b->bit = at;
      return -2;
    }
    for (uint32_t i = 0; i < a; i++) out[n++] = b->p[(b->bit >> 3) + i];
    b->bit += a * 8ull;
    return n;
  }
  if (ty == 1) {
    uint8_t l[320];
    for (int i = 0; i < 288; i++) l[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8;
    build(&L, l, 288, 0);
    memset(l, 5, 32);
    build(&D, l, 32, 0);
  } else if (tables(b, &L, &D))
    return -1;
  for (;;) {
    if (b->bit + 64 > b->end || n + 300 > room) {
      b->bit = at;
      return -2;
    }
    int s = decode(b, &L);
    if (s < 0) return -1;
    if (s < 256) {
      out[n++] = s;
      continue;
    }
    if (s == 256) return n;
    if (s > 285) return -1;
    int len = LB[s - 257] + take(b, LX[s - 257]), d = decode(b, &D);
    if (d < 0 || d > 29) return -1;
    int64_t from = n - (DB[d] + (int)take(b, DX[d]));
    if (from < 0) return -1;
    if (n - from >= len)
      memcpy(out + n, out + from, len * sizeof(Sym));
    else
      for (int i = 0; i < len; i++) out[n + i] = out[from + i];
    n += len;
  }
}
// First bit at or after b->bit where a dynamic block starts and the block after it makes sense too.
static int find_block(Bits* b, Sym* tmp, int64_t room) {
  static _Thread_local Huff L, D;
  for (uint64_t at = b->bit; at + 80000 * 8 < b->end; at++) {
    b->bit = at;
    uint64_t v = peek(b);
    if ((v & 7) != 4 || ((v >> 3) & 31) > 29 || ((v >> 8) & 31) > 29) continue;
    b->bit += 3;
    if (tables(b, &L, &D)) continue;
    b->bit = at;
    int last;
    int64_t n = block(b, tmp, WIN, room, &last);
    if (n < WIN + 1000) continue;
    uint64_t nx = b->bit;
    int ty = (peek(b) >> 1) & 3;
    if (ty == 3) continue;
    n = block(b, tmp, n, room, &last);
    (void)nx;
    if (n < 0) continue;
    b->bit = at;
    return 0;
  }
  return -1;
}
static void missing(Sym* out) {
  for (int i = 0; i < WIN; i++) out[i] = 256 + i;
}
