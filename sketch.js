
let cells = [];
let colors = ["#E83E83", "#C42C65", "#177F91", "#65BFC0", "#D7D83E", "#E7AC35", "#8061A8", "#293C77", "#DB6546"];
let video, handPose, hands = [];
let handX = 0, handY = 0;
let handActive = false, pinching = false;
let grabbedCells = [];
let showHand = true;
let showVideo = true;
let pushRadius = 160;
let pushStrength = 8;
let grabRadius = 100;

async function setup() {
  createCanvas(windowWidth, windowHeight);
  pixelDensity(1);
  frameRate(30);
  noiseDetail(3, 0.5);
  restart();
  video = createCapture(VIDEO);
  video.size(640, 480);
  video.hide();
  handPose = await ml5.handPose({maxHands: 1});
  handPose.detectStart(video, gotHands);
}

function gotHands(results) {
  hands = results;
}

function draw() {
  background("#F5F2E8");

  if (showVideo && video && video.elt.readyState >= 2) {
    push();
    translate(width, 0);
    scale(-1, 1);
    image(video, 0, 0, width, height);
    pop();
  }

  updateHand();

  if (frameCount % 12 === 0 && cells.length < 140) {
    let c = random(cells);
    let a = random(TWO_PI);
    let d = c.r * random(1.1, 1.8);
    addCell(c.x + cos(a) * d, c.y + sin(a) * d, random(12, 48));
  }

  for (let c of cells) c.update();

  interactWithCells();
  drawNetwork();

  for (let c of cells) c.display();

  if (showHand && handActive) {
    noFill();
    stroke(pinching ? "#E83E83" : "#65BFC0");
    strokeWeight(2);
    circle(handX, handY, (pinching ? grabRadius : pushRadius) * 2);
    noStroke();
    fill(255, 100, 100);
    circle(handX, handY, 10);
  }
}

function updateHand() {
  if (hands.length === 0) {
    handActive = false;
    pinching = false;
    grabbedCells = [];
    return;
  }

  let points = hands[0].keypoints;
  let thumb = points[4];
  let index = points[8];
  let wrist = points[0];
  let middle = points[9];
  let palmSize = dist(wrist.x, wrist.y, middle.x, middle.y);
  let pinchDist = dist(thumb.x, thumb.y, index.x, index.y);
  let ratio = pinchDist / max(palmSize, 1);
  let nextPinch = pinching ? ratio < 0.5 : ratio < 0.35;
  let px = nextPinch ? (thumb.x + index.x) / 2 : middle.x;
  let py = nextPinch ? (thumb.y + index.y) / 2 : middle.y;
  let tx = map(px, 0, video.width, width, 0);
  let ty = map(py, 0, video.height, 0, height);

  if (!handActive) {
    handX = tx;
    handY = ty;
  }

  handX = lerp(handX, tx, 0.4);
  handY = lerp(handY, ty, 0.4);
  handActive = true;

  if (nextPinch && !pinching) {
    grabbedCells = [];
    handX = tx;
    handY = ty;

    for (let c of cells) {
      if (dist(c.x, c.y, handX, handY) < grabRadius) {
        grabbedCells.push({cell: c, dx: c.x - handX, dy: c.y - handY});
      }
    }
  }

  if (!nextPinch) grabbedCells = [];
  pinching = nextPinch;
}

function interactWithCells() {
  if (!handActive) return;

  if (pinching) {
    for (let g of grabbedCells) {
      g.cell.x = constrain(lerp(g.cell.x, handX + g.dx, 0.3), 0, width);
      g.cell.y = constrain(lerp(g.cell.y, handY + g.dy, 0.3), 0, height);
    }
  } else {
    for (let c of cells) {
      let dx = c.x - handX;
      let dy = c.y - handY;
      let d = sqrt(dx * dx + dy * dy);

      if (d < pushRadius && d > 0.01) {
        let force = (1 - d / pushRadius) * pushStrength;
        c.x = constrain(c.x + dx / d * force, 0, width);
        c.y = constrain(c.y + dy / d * force, 0, height);
      }
    }
  }
}

function addCell(x, y, r) {
  if (cells.length >= 180) return;
  if (x < 0 || x > width || y < 0 || y > height) return;
  cells.push(new Cell(x, y, r));
}

function drawNetwork() {
  for (let i = 0; i < cells.length; i++) {
    for (let j = i + 1; j < cells.length; j++) {
      let a = cells[i];
      let b = cells[j];
      let gap = dist(a.x, a.y, b.x, b.y);
      let reach = (a.r + b.r) * 1.65;

      if (gap < reach) {
        let mx = (a.x + b.x) / 2;
        let my = (a.y + b.y) / 2;
        let bend = sin(a.seed + b.seed) * 22;
        let ink = color(a.ink);

        noFill();
        ink.setAlpha(45);
        stroke(ink);
        strokeWeight(min(a.r, b.r) * 0.32);
        bezier(a.x, a.y, mx + bend, my - bend, mx - bend, my + bend, b.x, b.y);

        ink.setAlpha(145);
        stroke(ink);
        strokeWeight(1.1);
        bezier(a.x, a.y, mx + bend, my - bend, mx - bend, my + bend, b.x, b.y);
      }
    }
  }
}

class Cell {
  constructor(x, y, r) {
    this.x = x;
    this.y = y;
    this.r = 2;
    this.target = r;
    this.seed = random(1000);
    this.ink = random(colors);
    this.secondary = random(colors);
    this.rotation = random(TWO_PI);
    this.stretch = random(0.65, 1.65);
    this.kind = floor(random(4));
    this.phase = random(TWO_PI);
    this.grains = [];

    for (let i = 0; i < 65; i++) {
      this.grains.push({a: random(TWO_PI), d: sqrt(random()) * 0.85, s: random(0.5, 5), alpha: random(30, 150), type: random()});
    }
  }

  update() {
    this.r = lerp(this.r, this.target, 0.025);

    for (let other of cells) {
      if (other === this) continue;

      let ox = this.x - other.x;
      let oy = this.y - other.y;
      let separation = sqrt(ox * ox + oy * oy);
      let limit = (this.r + other.r) * 0.62;

      if (separation < limit && separation > 0.01) {
        let f = (limit - separation) * 0.012;
        this.x += ox / separation * f;
        this.y += oy / separation * f;
      }
    }

    this.x += sin(frameCount * 0.012 + this.seed) * 0.12;
    this.y += cos(frameCount * 0.009 + this.seed) * 0.12;
    this.x = constrain(this.x, 0, width);
    this.y = constrain(this.y, 0, height);
  }

  contour(a, scaleValue) {
    let t = frameCount * 0.006;
    let n = noise(this.seed + cos(a) * 1.1, this.seed + sin(a) * 1.1, t);
    let wave = sin(a * 3 + this.phase + t) * 0.13;
    let pulse = sin(t + this.phase) * 0.06 + 1;
    return this.r * scaleValue * pulse * (map(n, 0, 1, 0.55, 1.45) + wave);
  }

  membrane(scaleValue, pigment, opacity, edge, weight) {
    let wash = color(pigment);
    wash.setAlpha(opacity);
    let outline = color(edge);
    outline.setAlpha(150);

    fill(wash);
    stroke(outline);
    strokeWeight(weight);
    beginShape();

    for (let i = 0; i < 90; i++) {
      let a = TWO_PI * i / 90;
      let rr = this.contour(a, scaleValue);
      vertex(cos(a) * rr * this.stretch, sin(a) * rr);
    }

    endShape(CLOSE);
  }

  display() {
    push();
    translate(this.x, this.y);
    rotate(this.rotation);
    let t = frameCount * 0.008;

    this.membrane(1.15, this.ink, 12, this.ink, 0.3);
    this.membrane(1, this.ink, 65, this.ink, 1.5);
    this.membrane(0.88, this.secondary, 35, this.ink, 0.6);

    if (this.kind === 0) {
      for (let i = 0; i < 5; i++) {
        this.membrane(0.78 - i * 0.12, this.secondary, 12, this.ink, 0.7);
      }
    }

    if (this.kind === 1) {
      for (let i = 0; i < 34; i++) {
        let a = TWO_PI * i / 34;
        let rr = this.contour(a, 0.91);
        let pigment = color(this.ink);
        pigment.setAlpha(120);
        stroke(pigment);
        strokeWeight(noise(i * 0.37, this.seed) * 1.5 + 0.5);
        noFill();
        bezier(cos(a) * this.r * 0.15, sin(a) * this.r * 0.15, cos(a + 0.2) * rr * 0.45 * this.stretch, sin(a + 0.2) * rr * 0.45, cos(a - 0.1) * rr * 0.7 * this.stretch, sin(a - 0.1) * rr * 0.7, cos(a) * rr * this.stretch, sin(a) * rr);
      }
    }

    if (this.kind === 2) {
      for (let i = 0; i < 8; i++) {
        let a = i * 2.399 + this.seed;
        let d = sqrt(i / 8) * this.r * 0.6;
        let pigment = color(this.secondary);
        pigment.setAlpha(110);
        fill(pigment);
        stroke(this.ink);
        strokeWeight(0.7);
        ellipse(cos(a) * d * this.stretch, sin(a) * d, this.r * 0.3, this.r * 0.22);
      }
    }

    for (let g of this.grains) {
      let a = g.a + sin(t + this.phase) * 0.04;
      let rr = this.contour(a, g.d);
      let gx = cos(a) * rr * this.stretch;
      let gy = sin(a) * rr;
      let pigment = color(g.type > 0.5 ? this.ink : this.secondary);
      pigment.setAlpha(g.alpha);
      noStroke();
      fill(pigment);
      let size = g.s * this.r / 40;
      ellipse(gx, gy, size, size * 0.8);

      if (g.type > 0.87) {
        noFill();
        stroke(pigment);
        strokeWeight(0.8);
        circle(gx, gy, size * 2.3);
      }
    }

    if (this.kind !== 2) {
      let nx = sin(this.seed + t) * this.r * 0.12;
      let ny = cos(this.seed + t) * this.r * 0.12;
      let pigment = color(this.secondary);
      pigment.setAlpha(140);
      fill(pigment);
      stroke(this.ink);
      strokeWeight(1.3);
      ellipse(nx, ny, this.r * 0.45, this.r * 0.34);
      pigment.setAlpha(190);
      fill(pigment);
      noStroke();
      circle(nx + this.r * 0.05, ny, this.r * 0.13);
    }

    pop();
  }
}

function restart() {
  cells = [];
  grabbedCells = [];
  pinching = false;

  for (let i = 0; i < 10; i++) {
    let a = random(TWO_PI);
    let d = random(15, 90);
    addCell(width / 2 + cos(a) * d, height / 2 + sin(a) * d, random(20, 65));
  }
}

function keyPressed() {
  if (key === "m" || key === "M") fullscreen(!fullscreen());
  if (key === " ") restart();
  if (key === "h" || key === "H") showHand = !showHand;
  if (key === "v" || key === "V") showVideo = !showVideo;
  if (key === "s" || key === "S") saveCanvas("Living Tissue", "png");
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  restart();
}
