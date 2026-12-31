// ---------- On the page ----------

const count = (n, word) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

// Draws the library in a box of the page and keeps it moving. A tap looks closer, and another one goes back.
// A tap on a cat pets it.
function showLibrary(frame, library, { day = false, labels = false, weather = randomWeather() } = {}) {
  const canvas = document.createElement("canvas"), context = canvas.getContext("2d");
  const small = document.createElement("canvas"), pen = small.getContext("2d"); // the drawing, pixel by pixel
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let room, image, size, close = false, visible = true, shape = "", waiting, touched = 0, turn = 0;

  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `Your notes as an old wizard's library: ${count(library.total, "note")}, ${count(library.tags.length, "tag")}`);
  frame.replaceChildren(canvas);

  function draw() {
    const dpr = devicePixelRatio || 1;
    close = false;
    frame.style.overflow = "hidden";
    const screen = [frame.clientWidth * dpr, frame.clientHeight * dpr];
    if (!screen[0] || !screen[1]) return;
    room = picture(planRoom(library, screen[1] > screen[0] * 1.1), { day, labels, weather, screen });
    small.width = room.width;
    small.height = room.height;
    image = pen.createImageData(room.width, room.height);
    touched = now();
    fit();
    paint();
  }

  // Whole screen pixels per drawn pixel look best. For other sizes it is drawn bigger and the browser makes it
  // smaller, so all its pixels look the same size.
  function fit() {
    const dpr = devicePixelRatio || 1, exact = (frame.offsetWidth * dpr) / room.width, near = Math.round(exact);
    const whole = near && Math.abs(exact / near - 1) < 0.02 ? near : exact, times = close || whole === near ? 1 : Math.ceil(exact);
    size = (close ? Math.max(2, Math.ceil(whole * 1.7)) : whole) / dpr;
    canvas.width = room.width * times;
    canvas.height = room.height * times;
    context.imageSmoothingEnabled = false;
    canvas.style.display = "block";
    canvas.style.width = `${room.width * size}px`;
    canvas.style.height = `${room.height * size}px`;
    canvas.style.imageRendering = close || whole === near ? "pixelated" : "auto";
    frame.style.overflow = close ? "auto" : "hidden";
    frame.style.cursor = close ? "zoom-out" : "zoom-in";
  }

  const now = () => (still ? 1.3 : performance.now() / 1000);

  function paint() {
    image.data.set(room.pixels);
    paintMoving(room, image.data, now());
    pen.putImageData(image, 0, 0);
    context.drawImage(small, 0, 0, canvas.width, canvas.height);
  }

  // Goes to that point of the drawing, or back to all of it.
  function zoom(x, y) {
    close = !close;
    fit();
    paint();
    frame.scrollTo(x * size - frame.clientWidth / 2, y * size - frame.clientHeight / 2);
  }

  frame.tabIndex = 0;
  frame.onclick = (event) => {
    if (!room) return;
    const box = canvas.getBoundingClientRect();
    const x = (event.clientX - box.left) / size, y = (event.clientY - box.top) / size, cat = !still && catAt(room, x, y, Math.max(13, 14 / size)); // a finger is not a pixel
    if (cat) room.petted = { ...cat, time: now() };
    else zoom(x, y);
  };
  frame.onkeydown = (event) => {
    if (room && event.key === "Enter") zoom(room.width / 2, room.height / 2);
  };

  // A big library takes a second or two, so it waits until the size stops changing.
  new ResizeObserver(() => {
    const box = `${frame.offsetWidth}x${frame.offsetHeight}`;
    if (box === shape) return;
    shape = box;
    clearTimeout(waiting);
    waiting = setTimeout(draw, room ? 200 : 30);
  }).observe(frame);

  if (!still) {
    new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(frame);
    for (const name of ["pointermove", "pointerdown", "keydown", "scroll"]) addEventListener(name, () => (touched = now()), { passive: true });
    // 10 drawings a second. After two minutes alone, only 5, so a page left open costs less.
    setInterval(() => {
      if (!room || !visible || document.hidden) return;
      if (now() - touched < 120 || turn++ % 2) paint();
    }, 100);
  }

  return {
    set(changes) {
      if ((changes.day ?? day) === day && (changes.labels ?? labels) === labels) return;
      ({ day = day, labels = labels } = changes);
      if (!room) return;
      clearTimeout(waiting);
      waiting = setTimeout(draw, 30);
    },
    // The drawing as a PNG in base64, big enough to share.
    png() {
      const big = document.createElement("canvas"), times = Math.ceil(1600 / small.width), pen = big.getContext("2d");
      big.width = small.width * times;
      big.height = small.height * times;
      pen.imageSmoothingEnabled = false;
      pen.drawImage(small, 0, 0, big.width, big.height);
      return big.toDataURL("image/png").split(",")[1];
    },
  };
}

// The home page has its library in the HTML.
for (const frame of document.querySelectorAll("[data-library]")) {
  const light = matchMedia("(prefers-color-scheme: light)");
  const library = JSON.parse(frame.dataset.library);
  const shown = showLibrary(frame, library, { day: light.matches, labels: library.labels });
  light.addEventListener("change", () => shown.set({ day: light.matches }));
}
