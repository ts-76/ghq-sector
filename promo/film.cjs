// 28s at 60 fps. The virtual camera and all cues use absolute seconds.
const { createCanvas } = require("@napi-rs/canvas"),
  fs = require("node:fs");
const cv = createCanvas(1920, 1080),
  W = 1920,
  H = 1080;
let c = cv.getContext("2d"),
  t;
const ink = "#091735",
  white = "#fafafa",
  blue = "#1659f5",
  sky = "#81daff",
  mono = "Menlo",
  sans = "Helvetica Neue",
  jp = "Hiragino Sans",
  tau = Math.PI * 2;
const clamp = (x) => Math.max(0, Math.min(1, x)),
  out = (at, d = 0.6) => 1 - (1 - clamp((t - at) / d)) ** 4;
function move(at, d = 0.6) {
  let x = clamp((t - at) / d);
  return x * x * x * (10 - 15 * x + 6 * x * x);
}
function g(x, y, s, fn, a = 1, r = 0) {
  if (a <= 0 || s <= 0) return;
  c.save();
  c.translate(x, y);
  c.rotate(r);
  c.scale(s, s);
  c.globalAlpha *= a;
  fn();
  c.restore();
}
function box(x, y, w, h, r, col, b, l = 2) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  paint(col, b, l);
}
function paint(col, b, l) {
  if (col) {
    c.fillStyle = col;
    c.fill();
  }
  if (b) {
    c.strokeStyle = b;
    c.lineWidth = l;
    c.stroke();
  }
}
function line(pts, col, l = 3, fill) {
  c.beginPath();
  for (let p of pts) c.lineTo(...p);
  c.lineCap = "round";
  c.lineJoin = "round";
  paint(fill, col, l);
}
function circle(x, y, r, col, b, l = 2) {
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  paint(col, b, l);
}
function grad(x, y, a, b, ...colors) {
  let f = c.createLinearGradient(x, y, a, b);
  colors.forEach((v, i) => f.addColorStop(i / (colors.length - 1), v));
  return f;
}
function glow(x, y, r, col) {
  let f = c.createRadialGradient(x, y, 0, x, y, r);
  f.addColorStop(0, col);
  f.addColorStop(1, col.slice(0, 7) + "00");
  box(x - r, y - r, 2 * r, 2 * r, 0, f);
}
function text(
  v,
  x,
  y,
  z,
  col = ink,
  font = jp,
  align = "center",
  weight = 800,
) {
  c.fillStyle = col;
  c.font = weight + " " + z + 'px "' + font + '"';
  c.textAlign = align;
  c.fillText(v, x, y);
}
function shadow(fn, blur = 40, y = 20, color = "#07288b26") {
  c.save();
  c.shadowColor = color;
  c.shadowBlur = blur;
  c.shadowOffsetY = y;
  fn();
  c.restore();
}
function sprite(w, h, fn) {
  const old = c,
    im = createCanvas(w, h);
  c = im.getContext("2d");
  c.translate(w / 2, h / 2);
  fn();
  c = old;
  return im;
}
function draw(im, x = 0, y = 0) {
  c.drawImage(im, x - im.width / 2, y - im.height / 2);
}
function bg(color) {
  box(0, 0, W, H, 0, color);
}
function title(v, y, z, at, col = ink, step = 0.037) {
  g(960, y, 1, () => {
    c.beginPath();
    c.rect(-980, -z * 1.15, 1960, z * 1.4);
    c.clip();
    [...v].forEach((ch, i) => {
      let p = out(at + step * i, 0.52);
      g(
        (i - (v.length - 1) / 2) * z,
        z * 1.32 * (1 - p),
        1,
        () => text(ch, 0, 0, z, col),
        p,
        -0.19 * (1 - p),
      );
    });
  });
}
function lens(x, y, s, col) {
  g(x, y, s, () => {
    circle(-5, -5, 22, null, col, 7);
    line(
      [
        [11, 11],
        [30, 30],
      ],
      col,
      8,
    );
  });
}
function logo(x, y, s, p = 0, light = false) {
  g(
    x,
    y,
    s,
    () => {
      for (let i = 2; i >= 0; i--)
        g(
          0,
          (i - 1) * (33 + p),
          1,
          () => {
            let pts = [
              [-89, 0],
              [0, -43],
              [89, 0],
              [0, 43],
              [-89, 0],
            ];
            line(pts, light ? white : blue, 12);
          },
          1,
        );
    },
    1,
  );
}
function cursor(x, y, s, at) {
  g(x, y, s * (1 - 0.16 * Math.exp(-((t - at) ** 2) / 0.004)), () => {
    shadow(
      () =>
        line(
          [
            [0, 0],
            [8, 78],
            [29, 56],
            [47, 89],
            [64, 79],
            [46, 48],
            [77, 44],
            [0, 0],
          ],
          "white",
          5,
          ink,
        ),
      16,
      6,
    );
  });
}
const names = [
  "shop",
  "notes",
  "ui-kit",
  "icons",
  "search-lab",
  "maps",
  "studio",
  "fonts",
  "forms",
  "docs",
  "motion",
  "auth",
  "blog",
  "video",
  "calendar",
  "api",
];
const hues = ["#1960ff", "#7653ed", "#00a0bc", "#3455e8", "#1476fc", "#0aa695"];
function icon(i, x, y, s) {
  g(x, y, s, () => {
    const col = hues[i % 6];
    box(-40, -40, 80, 80, 20, col);
    switch (i % 6) {
      case 0:
        box(-22, -12, 44, 35, 6, white);
        circle(0, -12, 11, null, white, 5);
        break;
      case 1:
        for (let k = 0; k < 3; k++)
          line(
            [
              [-19, -14 + 14 * k],
              [k === 2 ? 6 : 19, -14 + 14 * k],
            ],
            white,
            6,
          );
        break;
      case 2:
        for (let j of [-1, 1])
          for (let k of [-1, 1])
            box(j * 12 - 10, k * 12 - 10, 20, 20, 6, white);
        break;
      case 3:
        for (let j = 0; j < 4; j++)
          g(0, 0, 1, () => box(-6, -25, 12, 50, 6, white), 1, (j * tau) / 8);
        break;
      case 4:
        lens(0, 0, 0.75, white);
        break;
      case 5:
        line(
          [
            [-23, 16],
            [-9, -15],
            [8, 12],
            [23, -19],
          ],
          white,
          7,
        );
    }
  });
}
const chips = names.map((v, i) =>
  sprite(510, 242, () => {
    shadow(() => box(-192, -64, 384, 128, 30, "#ffffff", "#dce6ff"), 31, 13);
    icon(i, -122, 0, 0.96);
    text(v, -57, 16, v.length > 8 ? 39 : 46, ink, sans, "left", 700);
  }),
);
function intro() {
  bg(white);
  let q = move(3.08, 0.84);
  glow(960, 540, 1100, "#bad6ff96");
  for (let i = 15; i >= 0; i--) {
    let j = i % 8,
      a = (j * tau) / 8 + 0.18 * t + Math.floor(i / 8) * 0.42 + 0.9 * q,
      d = i < 8 ? 1 : 1.4;
    let x = Math.cos(a) * 927 * d,
      y = Math.sin(a) * 519 * d;
    let e = out(0.015 * j, 0.88);
    g(
      960 + x * (1 - q) * (2 - e),
      540 + y * (1 - q) * (2 - e),
      (0.84 + 0.2 * Math.sin(a * 3) + 0.07 * t) * (1 - q),
      () => draw(chips[i]),
      (i < 8 ? 1 : 0.46) * (1 - q),
      0.21 * Math.sin(i + t * 0.9) + q,
    );
  }
  let z = out(-0.13, 0.55),
    a = 1 - move(2.96, 0.5);
  g(
    960,
    540,
    (0.87 + 0.13 * z + 0.017 * t) * a,
    () => {
      shadow(
        () => box(-400, -198, 800, 149, 76, "white", "#aecaff", 3),
        50,
        15,
      );
      lens(-310, -123, 1.13, blue);
      let n = Math.floor(9 * clamp((t - 0.18) / 0.8));
      text("SearchBox".slice(0, n), -229, -95, 80, ink, mono, "left");
      if (t < 1.1 || t % 0.8 < 0.45) box(-229 + n * 48.2, -169, 5, 89, 0, blue);
      g(-960, -540, 1, () => title("どこで作った？", 660, 127, 0.85));
    },
    z,
  );
  if (t >= 3.18) {
    let v = move(3.18, 0.77);
    for (let i = 2; i >= 0; i--)
      circle(
        960,
        540,
        Math.max(0.01, 1220 * v + i * 155 * v),
        [blue, "#7ecaff", "#c3e2ff"][i],
      );
    logo(960, 540, out(3.37, 0.61) * 1.35, 140 * (1 - v), true);
  }
}
function brand() {
  bg(blue);
  let p = move(4, 0.68),
    q = move(5.36, 0.65);
  g(
    960,
    540,
    1 + q * 1.3,
    () => {
      logo(-483 * p, 0, 1.35 - 0.36 * p, 0, true);
      g(
        117,
        0,
        1,
        () => {
          c.beginPath();
          c.rect(-455, -160, 990, 330);
          c.clip();
          text(
            "ghq-sector",
            -460 - (1 - p) * 910,
            57,
            176,
            white,
            sans,
            "left",
            800,
          );
        },
        p,
      );
    },
    1 - q,
  );
  circle(960, 1250, 1640 * q, white);
}
const folders = [
  ["projects", "shop", "notes"],
  ["libraries", "ui-kit", "icons"],
  ["experiments", "search-lab", "maps"],
];
const backs = folders.map(() =>
  sprite(640, 560, () => {
    shadow(
      () => {
        box(-240, -165, 480, 335, 36, blue);
        box(-240, -213, 203, 115, 31, blue);
        line(
          [
            [-75, -210],
            [-45, -210],
            [22, -150],
            [-75, -150],
          ],
          null,
          0,
          blue,
        );
      },
      45,
      28,
    );
    box(-234, -161, 468, 320, 32, grad(0, -161, 0, 110, "#0847c7", "#001549"));
  }),
);
const face = sprite(620, 420, () => {
  c.transform(1, -0.025, 0, 1, 0, 0);
  box(
    -244,
    -116,
    488,
    264,
    33,
    grad(-160, -108, 125, 140, "#a0defff5", "#408afffa", "#1455f9", "#0539d8"),
    "#b4e4ff",
    3,
  );
  box(-238, -110, 476, 251, 29, null, "#ffffff44");
  line(
    [
      [-205, -102],
      [113, -102],
    ],
    "#ffffffab",
    2,
  );
  for (let i = 0; i < 14; i++)
    line(
      [
        [112 + 5 * i, 84],
        [112 + 5 * i, 109],
      ],
      "#ffffffa9",
      i % 3 === 1 ? 3 : 1,
    );
});
function library() {
  bg(white);
  glow(950, 910, 950, "#cde2ff9a");
  let end = move(9.27, 0.74);
  g(
    960,
    540,
    1 + end * 0.55,
    () => {
      g(-960, -540, 1, () =>
        title("プロジェクトを、カテゴリで整理。", 225, 86, 6.04, ink, 0.026),
      );
      for (let i = 0; i < 3; i++) {
        let a = 6.04 + 0.16 * i,
          p = out(a, 0.83),
          h = move(8.84 + 0.076 * i, 0.48);
        g(
          (i - 1) * 570,
          174 + 660 * (1 - p),
          0.99,
          () => {
            draw(backs[i]);
            for (let k = 0; k < 2; k++) {
              let j = i * 2 + k,
                e = out(6.55 + 0.14 * j, 0.8);
              g(
                (k ? 17 : -17) + (i - 1) * 490 * (1 - e),
                -306 + k * 111 - 91 * (1 - e) + h * 357,
                0.99,
                () => draw(chips[j]),
                e,
                (k ? 1 : -1) * (0.042 + 0.36 * (1 - e)),
              );
            }
            draw(face, 0, 52);
            text(
              folders[i][0],
              -201,
              99,
              i === 2 ? 53 : 62,
              "white",
              sans,
              "left",
            );
          },
          p,
          (1 - p) * (i - 1) * 0.31,
        );
      }
    },
    1 - end,
  );
  box(0, 1080 * (1 - end), 1920, 1080, 0, ink);
}
function terminal() {
  bg(ink);
  glow(960, 1160, 1240, "#174ed9bb");
  let zoom = move(10.68, 0.74),
    lift = move(14.43, 0.57);
  g(
    960,
    540,
    1 + 0.25 * (1 - zoom) + lift * 0.38,
    () => {
      let y = -220 * zoom;
      let n = Math.floor(19 * clamp((t - 10.06) / 1.06));
      text("$", -709, y, 86, sky, mono, "left");
      text(
        "gsec grep SearchBox".slice(0, n),
        -610,
        y,
        86,
        "white",
        mono,
        "left",
      );
      if (t < 11.25) box(-610 + 51.78 * n, y - 75, 40, 90, 4, sky);
      g(-960, -540, 1, () =>
        title("登録したリポジトリを横断検索。", 167, 60, 10.92, white, 0.02),
      );
      for (let i = 0; i < 2; i++) {
        let p = out(11.32 + 0.47 * i, 0.54),
          y = -47 + 237 * i;
        g(
          0,
          y + 80 * (1 - p),
          1,
          () => {
            box(-749, -77, 1498, 204, 26, "#ffffff0c", "#709fff61", 2);
            text(
              i
                ? "libraries/ui-kit/src/SearchBox.tsx"
                : "projects/shop/src/Catalog.tsx",
              -700,
              -1,
              43,
              sky,
              mono,
              "left",
            );
            text(i ? "実装" : "使用例", 684, -3, 32, "white", jp, "right");
            let pre = i ? "export function " : "<",
              x = -700 + pre.length * 29.5;
            text(pre, -700, 76, 49, "white", mono, "left");
            box(x - 4, 18, 274 * move(12.33 + i * 0.23, 0.44), 76, 9, blue);
            text(
              i ? "SearchBox() {" : 'SearchBox placeholder="商品を検索" />',
              x,
              76,
              49,
              "white",
              mono,
              "left",
            );
          },
          p,
        );
      }
      let k = move(12.86, 0.94);
      cursor(826 - 1282 * k, 640 - 618 * k, 1.2, 14.14);
    },
    1 - lift,
  );
  circle(960, 540, lift * 1160, white);
}
// Product illustration and a match cut between two example apps.
const prints = [0, 1, 2].map((i) =>
  sprite(400, 425, () => {
    box(-200, -212, 400, 425, 10, ["#163af0", "#c7edff", "#181747"][i]);
    c.clip();
    if (i === 0) {
      for (let k = 0; k < 56; k++)
        g(
          0,
          0,
          1,
          () => {
            c.beginPath();
            c.ellipse(0, 0, 167, 69, 0, 0, tau);
            paint(
              null,
              grad(-160, 0, 160, 0, "#12e7ff", "#98fff9", "#0d52ff"),
              3,
            );
          },
          1,
          k * 0.043,
        );
    } else if (i === 1) {
      for (let k = 0; k < 12; k++)
        g(
          0,
          0,
          1,
          () => {
            box(
              -37,
              -172,
              74,
              172,
              37,
              grad(0, -172, 0, 0, "#130278", "#795aff", "#efc8ff"),
            );
          },
          1,
          (k * tau) / 12,
        );
      circle(0, 0, 44, "#dfff72");
    } else {
      for (let k = 0; k < 60; k++)
        g(
          -182,
          80,
          1,
          () => {
            c.beginPath();
            c.moveTo(-80, 60);
            c.bezierCurveTo(90, -447, 232, 302, 479, -302);
            paint(null, grad(0, 0, 380, 0, "#2160ff", "#ee95ff", "#8967f8"), 4);
          },
          1,
          k * -0.012,
        );
    }
    text(["Orbit", "Bloom", "Waves"][i], -170, 182, 35, "white", sans, "left");
  }),
);
function app(i) {
  shadow(() => box(-790, -232, 1580, 870, 44, "#ffffff", "#d7e2fa", 3), 66, 30);
  icon(i, -675, -139, 1.03);
  text(i ? "notes" : "shop", -611, -117, 69, ink, sans, "left");
  for (let k = 0; k < 3; k++)
    circle(610 + 37 * k, -141, 9, k === 0 ? blue : "#c3cde8");
  if (!i) {
    for (let k = 0; k < 3; k++)
      g(-451 + k * 451, 240 + (1 - out(15 + 0.093 * k, 0.81)) * 330, 1, () =>
        draw(prints[k]),
      );
  } else {
    for (let k = 0; k < 3; k++) {
      let p = move(19.36, 0.5),
        y = 103 + 144 * k - 144 * p;
      g(
        -620,
        y,
        1,
        () => {
          box(0, -52, 115, 103, 18, ["#e1edff", "#ddf2ff", "#ebebff"][k]);
          icon(k + 1, 57, 0, 0.84);
          if (k === 1) box(158, -37, 91 * p, 56, 6, "#9ddfff");
          text(
            ["今週のアイデア", "旅行の持ち物リスト", "読書メモ"][k],
            162,
            9,
            42,
            ink,
            jp,
            "left",
          );
          box(163, 34, [622, 469, 736][k], 12, 6, "#dee6f4");
          text(
            ["10:24", "09:15", "08:07"][k],
            1244,
            11,
            30,
            "#697997",
            mono,
            "right",
          );
        },
        k === 1 ? 1 : 1 - p,
      );
    }
  }
}
function field(label, scale = 1) {
  g(0, 0, scale, () => {
    shadow(() => box(-397, -66, 794, 132, 68, "white", blue, 5), 24, 9);
    lens(-319, 0, 1, blue);
    text(label, -245, 18, 50, ink, jp, "left", 700);
    box(262, -48, 109, 96, 52, blue);
    line(
      [
        [294, 0],
        [337, 0],
        [318, -19],
      ],
      "white",
      6,
    );
    line(
      [
        [337, 0],
        [318, 19],
      ],
      "white",
      6,
    );
  });
}
function examples() {
  bg(white);
  glow(960, 715, 1280, "#b6d2ffb0");
  let a = move(14.96, 0.72),
    b = move(16.29, 0.74),
    d = move(17.62, 0.85),
    exit = move(20.39, 0.61);
  let z = 1 + 0.1 * (1 - a) - 0.11 * b + 0.11 * d;
  g(960, 595 + 580 * (1 - a), z, () => {
    g(-2140 * b, 0, 1, () => app(0), 1 - b, -0.17 * b);
    g(2140 * (1 - d), 0, 1, () => app(1), d, 0.17 * (1 - d));
  });
  let focus = b - d;
  g(
    960,
    456 + 80 * focus,
    1 + 0.39 * focus,
    () => {
      let label =
        t < 17.42
          ? "商品を検索"
          : t < 19.23
            ? "メモを検索"
            : t < 19.38
              ? "旅"
              : "旅行";
      field(label);
      if (t > 19.23 && t < 20.55)
        box(-241 + (t < 19.38 ? 50 : 100), -33, 4, 65, 0, blue);
    },
    1,
  );
  g(
    960,
    708,
    1,
    () => {
      box(-379, -54, 758, 103, 22, ink);
      text("<SearchBox />", 0, 14, 56, sky, mono);
    },
    focus,
  );
  g(
    0,
    -125 * b,
    1,
    () => title("見つけた使用例を、", 216, 101, 15, ink, 0.036),
    1 - b,
  );
  g(
    0,
    120 * (1 - d),
    1,
    () => title("別のアプリの開発に。", 216, 101, 17.77, blue, 0.036),
    d,
  );
  if (t > 18.44)
    cursor(
      1750 - 820 * move(18.44, 0.65),
      985 - 509 * move(18.44, 0.65),
      1.1,
      19.1,
    );
  if (exit) circle(960, 540, exit * 1180, blue);
}
function payoff() {
  bg(blue);
  let p = move(21.76, 0.53),
    q = move(23.25, 0.75);
  g(
    960,
    540,
    1 + q * 2.6,
    () => {
      for (let i = 1; i < 16; i++) {
        let r = (i * 94 + t * 166) % 1504;
        g(
          0,
          0,
          1,
          () => {
            c.beginPath();
            c.ellipse(0, 0, r * 1.3, r * 0.72, 0, 0, tau);
            paint(null, "#96dfff40", 2);
          },
          1,
          -0.4 + 0.04 * t,
        );
      }
    },
    1 - q,
  );
  g(
    0,
    -117 * p,
    1,
    () => title("探す時間を、", 593, 162, 21, white, 0.046),
    1 - q,
  );
  g(
    0,
    0,
    1,
    () => title("作る時間に。", 702, 181, 21.83, "#bdf6ff", 0.052),
    1 - q,
  );
  circle(960, 540, 1190 * q, white);
}
function end() {
  bg(white);
  let p = out(24, 0.89);
  logo(960, 262, 1.18 + 0.16 * (1 - p), 130 * (1 - p));
  g(
    960,
    0,
    1,
    () => text("ghq-sector", 0, 563 + 92 * (1 - p), 206, ink, sans),
    p,
  );
  title("プロジェクトを横断して、実装を探せる。", 698, 56, 24.33, ink, 0.021);
  let a = out(24.88, 0.6);
  g(
    960,
    845 + 83 * (1 - a),
    1,
    () => {
      box(-415, -62, 830, 124, 62, ink);
      text("$", -342, 16, 46, sky, mono, "left");
      text("npx ghq-sector init", -283, 16, 48, white, mono, "left");
      if (t % 0.95 < 0.55) box(285, -30, 24, 57, 2, sky);
    },
    a,
  );
}
function movie(sec) {
  t = sec;
  if (t < 4) intro();
  else if (t < 6) brand();
  else if (t < 10) library();
  else if (t < 15) terminal();
  else if (t < 21) examples();
  else if (t < 24) payoff();
  else end();
}
if (process.argv[2] === "cover") {
  movie(8.52);
  box(0, 275, 1920, 66, 0, grad(0, 275, 0, 341, white, "#fafafa00"));
  box(0, 0, 1920, 275, 0, white);
  logo(501, 153, 0.89);
  text("ghq-sector", 626, 203, 154, ink, sans, "left");
  fs.writeFileSync("cover.png", cv.toBuffer("image/png"));
} else if (process.argv[2] === "proof") {
  let sheet = createCanvas(1440, 1620),
    s = sheet.getContext("2d");
  [
    0.7, 2.3, 3.7, 5.1, 7.1, 8.5, 10.5, 12.2, 14, 15.9, 17.25, 18.9, 20.25,
    21.6, 22.95, 24.4, 25.2, 27,
  ].forEach((v, i) => {
    movie(v);
    s.drawImage(cv, (i % 3) * 480, Math.floor(i / 3) * 270, 480, 270);
  });
  fs.writeFileSync("/tmp/sector-proof.png", sheet.toBuffer("image/png"));
} else
  for (let i = 0; i < 1680; i++) {
    movie(i / 60);
    let buf = cv.data();
    for (let k = 0; k < buf.length;) k += fs.writeSync(1, buf, k);
  }
