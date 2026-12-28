// The last half hour of a NASDAQ day, read from the middle of its compressed file.
// usage: grab HEAD.gz OUTDIR [warmMB] < compressed bytes from some point before 15:34
// HEAD.gz is the first few MB of the same file: it lists the stocks.
// Writes OUTDIR/noii.bin.gz (every closing auction announcement), cross.bin.gz (closing prices), quotes.bin.gz (best
// prices and trades every 5 seconds) and names.txt.
#include <math.h>
#include <unistd.h>
#include <zlib.h>
#include "inflate_mid.h"
#define NL 65536
static char name[NL][9];
static uint8_t keep[NL];  // 1 NASDAQ-listed, 2 other funds we watch
static const uint8_t MLEN[128] = {['S'] = 12, ['R'] = 39, ['H'] = 25, ['Y'] = 20, ['L'] = 26, ['V'] = 35, ['W'] = 12,
                                  ['K'] = 28, ['J'] = 35, ['h'] = 21, ['A'] = 36, ['F'] = 40, ['E'] = 31, ['C'] = 36,
                                  ['X'] = 23, ['D'] = 19, ['U'] = 35, ['P'] = 44, ['Q'] = 40, ['B'] = 19, ['I'] = 50,
                                  ['N'] = 20, ['O'] = 48};
static void die(const char* s) {
  fprintf(stderr, "FAILED: %s\n", s);
  exit(2);
}
// ---- the missing bytes: 0-255 once worked out, -1 unknown, -2 the top byte of the clock
static int known[WIN];
static inline int by(Sym s) { return s < 256 ? s : known[s - 256]; }
static uint64_t be(const uint8_t* p, int n) {
  uint64_t v = 0;
  while (n--) v = v << 8 | *p++;
  return v;
}
static void head(const char* f, const char* dir) {
  gzFile g = gzopen(f, "rb");
  uint8_t h[2], m[256];
  char q[600];
  snprintf(q, 600, "%s/names.txt", dir);
  FILE* o = fopen(q, "w");
  static const char* F[] = {"SPY", "QQQ", "IWM", "DIA", "XLK", "XLF", "XLE", "XLV", "XLI", "XLY", "XLP", "XLU", "SMH", "XBI"};
  int n = 0;
  while (gzread(g, h, 2) == 2) {
    int L = h[0] << 8 | h[1];
    if (L > 255 || gzread(g, m, L) != L) break;
    if (m[0] != 'R') continue;
    int loc = m[1] << 8 | m[2];
    memcpy(name[loc], m + 11, 8);
    char s[9];
    memcpy(s, m + 11, 8);
    s[8] = 0;
    for (int i = 7; i >= 0 && s[i] == ' '; i--) s[i] = 0;
    keep[loc] = m[19] == 'Q' || m[19] == 'G' || m[19] == 'S';
    for (unsigned i = 0; i < sizeof F / sizeof *F; i++)
      if (!strcmp(s, F[i])) keep[loc] = 2;
    if (keep[loc])
      fprintf(o, "%d %s %c %c %.2s etp=%c round=%u keep=%d\n", loc, s, m[19], m[26], m + 27, m[33], (unsigned)be(m + 21, 4), keep[loc]), n++;
  }
  fclose(o);
  gzclose(g);
  if (n < 1000) die("too few stocks in the head of the file");
  fprintf(stderr, "%d stocks followed\n", n);
}
// ---- orders, price levels and best prices, from orders seen since the start point
typedef struct {
  uint64_t k;
  uint32_t sh, px;
  uint16_t loc;
  uint8_t side;
} Ord;
static Ord* H;
static uint64_t cap = 1u << 22, cnt;
static inline uint64_t mixk(uint64_t k) {
  k *= 0x9E3779B97F4A7C15ull;
  return k ^ (k >> 29);
}
static Ord* find(uint64_t k) {
  for (uint64_t i = mixk(k) & (cap - 1); H[i].k; i = (i + 1) & (cap - 1))
    if (H[i].k == k) return H + i;
  return 0;
}
static void put(Ord o) {
  if (cnt * 10 > cap * 6) {
    Ord* old = H;
    uint64_t oc = cap;
    cap *= 2;
    H = calloc(cap, sizeof(Ord));
    cnt = 0;
    for (uint64_t i = 0; i < oc; i++)
      if (old[i].k) put(old[i]);
    free(old);
  }
  uint64_t i = mixk(o.k) & (cap - 1);
  while (H[i].k) i = (i + 1) & (cap - 1);
  H[i] = o;
  cnt++;
}
static void del(Ord* e) {
  uint64_t i = e - H, j = i, h;
  for (;;) {
    H[i].k = 0;
    do {
      j = (j + 1) & (cap - 1);
      if (!H[j].k) {
        cnt--;
        return;
      }
      h = mixk(H[j].k) & (cap - 1);
    } while (i <= j ? (i < h && h <= j) : (i < h || h <= j));
    H[i] = H[j];
    i = j;
  }
}
typedef struct {
  uint32_t* px;   // sorted so that the best price is last
  uint32_t* qty;
  int n, room;
} Side;
static Side S[NL][2];  // 0 buyers, 1 sellers
static void level(int loc, int sd, uint32_t px, int64_t d) {
  Side* s = &S[loc][sd];
  int lo = 0, hi = s->n;
  while (lo < hi) {
    int c = (lo + hi) / 2;
    if (sd == 0 ? s->px[c] < px : s->px[c] > px) lo = c + 1;
    else hi = c;
  }
  if (lo < s->n && s->px[lo] == px) {
    int64_t q = (int64_t)s->qty[lo] + d;
    if (q > 0) s->qty[lo] = q;
    else {
      memmove(s->px + lo, s->px + lo + 1, (s->n - lo - 1) * 4);
      memmove(s->qty + lo, s->qty + lo + 1, (s->n - lo - 1) * 4);
      s->n--;
    }
    return;
  }
  if (d <= 0) return;
  if (s->n == s->room) {
    s->room = s->room ? s->room * 2 : 16;
    s->px = realloc(s->px, s->room * 4);
    s->qty = realloc(s->qty, s->room * 4);
  }
  memmove(s->px + lo + 1, s->px + lo, (s->n - lo) * 4);
  memmove(s->qty + lo + 1, s->qty + lo, (s->n - lo) * 4);
  s->px[lo] = px;
  s->qty[lo] = d;
  s->n++;
}
// ---- output
#pragma pack(push, 1)
typedef struct {
  uint64_t t;
  uint32_t loc, paired, imb, far, near, ref;
  uint8_t dir, var, pad[2];
} Noii;
typedef struct {
  uint32_t sec;
  uint16_t loc, flags;
  uint32_t bid, ask, bq, aq, buy, sell, last;
} Quote;
typedef struct {
  uint64_t t, sh;
  uint32_t loc, px;
} Cross;
#pragma pack(pop)
static gzFile fn, fq, fc;
static uint32_t buy[NL], sell[NL], last_[NL], stale[NL];
static const uint64_t G = 1000000000ull;
static uint64_t next_ = 56400, prev, first, clocklow;  // quotes from 15:40
static int clock_known;
static uint64_t nmsg, nn, nc, unknown_, badframe, unseen, seen;
static void snap(uint64_t sec) {
  for (int l = 0; l < NL; l++) {
    Side *b = &S[l][0], *a = &S[l][1];
    if (!keep[l] || !b->n || !a->n) continue;
    Quote q = {sec, l, stale[l] > 65535 ? 65535 : stale[l], b->px[b->n - 1], a->px[a->n - 1], b->qty[b->n - 1], a->qty[a->n - 1], buy[l], sell[l], last_[l]};
    gzwrite(fq, &q, sizeof q);
  }
}
static int done;
static FILE* dump;  // for the test: every message as decoded
static void message(const uint8_t* m, uint64_t t) {
  if (dump) fwrite(m, 1, MLEN[m[0]], dump);
  int loc = m[1] << 8 | m[2];
  nmsg++;
  if (!first) first = t;
  if (t + G < prev) badframe++;
  prev = t;
  if (clock_known)
    while (t >= next_ * G && next_ <= 57600) {
      snap(next_);
      next_ += 5;
    }
  if (t > (57600 + 90) * G) {
    done = 1;
    return;
  }
  if (!keep[loc]) return;
  Ord* e;
  switch (m[0]) {
    case 'A':
    case 'F': {
      Ord o = {be(m + 11, 8), be(m + 20, 4), be(m + 32, 4), loc, m[19] == 'S'};
      put(o);
      level(loc, o.side, o.px, o.sh);
      break;
    }
    case 'E':
    case 'C': {
      uint32_t n = be(m + 19, 4);
      if (!(e = find(be(m + 11, 8)))) {
        unseen++;
        stale[loc]++;
        break;
      }
      seen++;
      *(e->side ? &buy[loc] : &sell[loc]) += n;
      last_[loc] = m[0] == 'C' ? be(m + 32, 4) : e->px;
      level(loc, e->side, e->px, -(int64_t)n);
      if (e->sh <= n) del(e);
      else e->sh -= n;
      break;
    }
    case 'X':
      if ((e = find(be(m + 11, 8)))) {
        uint32_t n = be(m + 19, 4);
        level(loc, e->side, e->px, -(int64_t)n);
        if (e->sh <= n) del(e);
        else e->sh -= n;
      }
      break;
    case 'D':
      if ((e = find(be(m + 11, 8)))) {
        level(loc, e->side, e->px, -(int64_t)e->sh);
        del(e);
      }
      break;
    case 'U':
      if ((e = find(be(m + 11, 8)))) {
        Ord o = *e;
        level(loc, e->side, e->px, -(int64_t)e->sh);
        del(e);
        o.k = be(m + 19, 8);
        o.sh = be(m + 27, 4);
        o.px = be(m + 31, 4);
        put(o);
        level(loc, o.side, o.px, o.sh);
      }
      break;
    case 'P':
      last_[loc] = be(m + 32, 4);
      break;
    case 'Q':
      if (m[39] == 'C') {
        Cross c = {t, be(m + 11, 8), loc, be(m + 27, 4)};
        gzwrite(fc, &c, sizeof c);
        nc++;
      }
      break;
    case 'I':
      if (m[48] == 'C') {
        if (!clock_known) die("the auction had already begun: start further back");
        Noii n = {t, loc, be(m + 11, 8), be(m + 19, 8), be(m + 36, 4), be(m + 40, 4), be(m + 44, 4), m[27], m[49], {0, 0}};
        gzwrite(fn, &n, sizeof n);
        nn++;
      }
      break;
  }
}
// One framed message in symbols. Fills in what can be worked out, handles the clock's top byte.
static void message_syms(const Sym* s, int L) {
  uint8_t m[64];
  for (int i = 0; i < L; i++) {
    int v = by(s[i]);
    if (v == -1) {
      unknown_++;
      v = 0;
    }
    m[i] = v < 0 ? 0 : v;
  }
  uint64_t low = be(m + 6, 5), t;
  if (by(s[5]) >= 0) {
    t = be(m + 5, 6);
    if (!clock_known) {
      clock_known = 1;
      int top = m[5] - (clocklow && low + 60 * G < clocklow);
      fprintf(stderr, "clock found: started at %.0f s\n", (((uint64_t)top << 40) + first) / 1e9);
    }
  } else {
    if (clocklow && low + 60 * G < clocklow) die("clock wrapped without being seen");
    t = low;
  }
  clocklow = low;
  message(m, t);
}
// ---- the crossword: what must each missing byte have been?
static int framed(const Sym* o, int64_t i, int64_t n) {  // do 300 messages in a row make sense from here?
  for (int k = 0; k < 300; k++) {
    if (i + 60 > n) return 0;
    if (o[i] && o[i] < 256) return 0;
    int ty = o[i + 2] < 128 ? o[i + 2] : 0, L = ty ? MLEN[ty] : 0;
    if (!L || (o[i + 1] < 256 && o[i + 1] != L)) return 0;
    i += L + 2;
  }
  return 1;
}
static int clash;
static void is(Sym s, int v) {
  if (s < 256) return;
  int* k = &known[s - 256];
  if (*k == -1) *k = v;
  else if (*k != v) clash++;
}
static int64_t solve(const Sym* o, int64_t n) {  // returns where a message starts, or -1
  int64_t from = n - 6000000 > WIN + (n - WIN) / 2 ? n - 6000000 : WIN + (n - WIN) / 2, i = from;
  while (i < from + 5000 && !framed(o, i, n)) i++;
  if (i == from + 5000) return -1;
  int64_t start = i;
  int fifth = 0;
  for (int pass = 0; pass < 2; pass++)
    for (i = start; i + 60 < n;) {
      int ty = by(o[i + 2]), L = ty > 0 && ty < 128 ? MLEN[ty] : 0;
      if (!L) return -1;
      const Sym* m = o + i + 2;
      is(o[i], 0);
      is(o[i + 1], L);
      is(m[5], -2);
      int hi = by(m[1]), lo = by(m[2]);
      if (strchr("AFECXDUP", ty)) {  // order numbers stay below 2^40, and their fifth byte hardly changes
        is(m[11], 0), is(m[12], 0), is(m[13], 0);
        if (m[14] < 256) fifth = m[14];
        if (pass) is(m[14], fifth);
      }
      if (ty == 'A' || ty == 'F') is(m[20], 0);  // nor do orders reach 16 million shares
      if ((ty == 'A' || ty == 'F' || ty == 'P') && hi >= 0 && lo >= 0)
        for (int j = 0; j < 8; j++) is(m[24 + j], (uint8_t)name[hi << 8 | lo][j]);
      i += L + 2;
    }
  return start;
}
int main(int c, char** v) {
  if (c < 3) die("usage");
  char q[600];
  head(v[1], v[2]);
  H = calloc(cap, sizeof(Ord));
  if (getenv("DUMP")) dump = fopen(getenv("DUMP"), "wb");
#define OPEN(f, n) snprintf(q, 600, "%s/" n, v[2]), f = gzopen(q, "wb5")
  OPEN(fn, "noii.bin.gz"), OPEN(fq, "quotes.bin.gz"), OPEN(fc, "cross.bin.gz");
  int64_t warm = (c > 3 ? atoi(v[3]) : 16) * 1000000ll;
  for (int i = 0; i < WIN; i++) known[i] = -1;
  int64_t ic = 96 << 20, have = 0, room = 640ll << 20;
  uint8_t* in = calloc(ic + 16, 1);
  Sym* o = malloc(room * sizeof(Sym));
  Bits b = {in, 0, 0};
  int64_t n = WIN, at = -1, took = 0;
  int eof = 0, started = 0, last = 0;
  while (!done) {
    int64_t used = b.bit >> 3;
    if (used > 0) {
      memmove(in, in + used, have - used);
      have -= used;
      b.bit &= 7;
    }
    while (!eof && (at < 0 ? took < warm : have < 24 << 20)) {
      int64_t r = read(0, in + have, ic - have);
      if (r <= 0) eof = 1;
      else have += r, took += r;
    }
    memset(in + have, 0, 16);
    b.end = have * 8;
    if (!started) {
      if (find_block(&b, o, room)) die("no block found");
      missing(o);
      started = 1;
      fprintf(stderr, "first block starts at bit %llu\n", (unsigned long long)b.bit);
    }
    int64_t r, n0 = n;
    while ((r = block(&b, o, n, room, &last)) >= 0) {
      n = r;
      if (last || n + (8 << 20) > room) break;
    }
    if (r == -1) die("broken block");
    if (at < 0) {
      at = solve(o, n);
      int left = 0, clk = 0, other = at < 0;  // not lined up yet: read more
      uint8_t mark[WIN] = {0};
      for (int64_t i = n - WIN; i < n; i++)
        if (o[i] > 255 && !mark[o[i] - 256]) {
          mark[o[i] - 256] = 1;
          left++;
          int k = known[o[i] - 256];
          clk += k == -2;
          other += k == -1;
        }
      fprintf(stderr, "%.1f MB in: %d missing bytes still in use, %d the clock's, %d not worked out, %d clashes\n", took / 1e6, left, clk, other, clash);
      if (other || clash) {
        if (took > 80000000 || eof) die("some bytes could not be worked out");
        warm = took + warm / 2;
        started = 1;
        at = -1;
        clash = 0;
        for (int i = 0; i < WIN; i++) known[i] = -1;
        continue;
      }
      static int why[128][64];
      for (int64_t i = at; i + 60 < n;) {  // start after the last message with a byte nobody could work out
        int L = by(o[i + 1]), bad = 0;
        for (int j = 0; j < L; j++) if (by(o[i + 2 + j]) == -1) bad = 1, why[by(o[i + 2]) & 127][j]++;
        i += L + 2;
        if (bad) at = i;
      }
      if (getenv("DUMP"))
        for (int i = 0; i < 128 * 64; i++)
          if (why[i / 64][i % 64]) fprintf(stderr, "not worked out early on: %c byte %d, %d times\n", i / 64, i % 64, why[i / 64][i % 64]);
    }
    // parse whole messages
    while (at + 2 < n && !done) {
      int L = by(o[at + 1]), hi = by(o[at]), ty;
      if (hi != 0 || L < 12 || L > 60) {
        for (int j = -8; j < 60; j++) fprintf(stderr, o[at + j] < 256 ? "%02x " : "?%d ", o[at + j] < 256 ? o[at + j] : o[at + j] - 256);
        fprintf(stderr, "at %lld of %lld\n", at, n);
        die("lost the message boundaries");
      }
      if (at + 2 + L > n) break;
      ty = by(o[at + 2]);
      if (ty < 0 || ty > 127 || MLEN[ty] != L) die("message with the wrong length");
      message_syms(o + at + 2, L);
      at += L + 2;
    }
    int64_t cut = n - WIN < at ? n - WIN : at;  // keep the window and any half message
    if (cut > 0) {
      memmove(o, o + cut, (n - cut) * sizeof(Sym));
      n -= cut;
      at -= cut;
    }
    (void)n0;
    if (last) break;
    if (eof && r == -2 && b.end - b.bit < 4096 * 8 * 4) break;
  }
  gzclose(fn), gzclose(fq), gzclose(fc);
  fprintf(stderr, "%llu messages, last at %.1f s, %llu auction announcements, %llu closing prices, read %.0f MB\n", (unsigned long long)nmsg, prev / 1e9, (unsigned long long)nn, (unsigned long long)nc, took / 1e6);
  fprintf(stderr, "bytes not worked out %llu, clock steps back %llu, trades against orders older than the start %.2f%%\n", (unsigned long long)unknown_, (unsigned long long)badframe, 100. * unseen / (seen + unseen + 1));
  return done && nc > 1000 && !unknown_ ? 0 : 3;
}
