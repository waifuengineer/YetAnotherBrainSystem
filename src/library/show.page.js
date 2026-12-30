// ---------- On the page ----------

const count = (n, word) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

// Draws the library in a box of the page and keeps it moving. A tap looks closer, and another one goes back.
function showLibrary(frame, library, { day = false, labels = false, weather = randomWeather() } = {}) {
  const canvas = document.createElement("canvas"), context = canvas.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let room, image, size, close = false, visible = true, shape = "", waiting;

  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `Your notes as an old wizard's library: ${count(library.total, "note")}, ${count(library.tags.length, "tag")}`);
  frame.replaceChildren(canvas);

  function draw() {
    const dpr = devicePixelRatio || 1;
    close = false;
    frame.style.overflow = "hidden";
    const screen = [frame.clientWidth * dpr, frame.clientHeight * dpr];
    if (!screen[0] || !screen[1]) return;
    room = picture(planRoom(library), { day, labels, weather, screen });
    canvas.width = room.width;
    canvas.height = room.height;
    image = context.createImageData(room.width, room.height);
    fit();
    paint();
  }

  // Whole screen pixels per drawn pixel look best. It takes another size only when that leaves the room too small.
  function fit() {
    const dpr = devicePixelRatio || 1, exact = (frame.offsetWidth * dpr) / room.width, near = Math.round(exact);
    const whole = near && Math.abs(exact / near - 1) < 0.02 ? near : exact;
    size = (close ? Math.max(2, Math.ceil(whole * 1.7)) : whole) / dpr;
    canvas.style.display = "block";
    canvas.style.width = `${room.width * size}px`;
    canvas.style.height = `${room.height * size}px`;
    canvas.style.imageRendering = whole < 1 && !close ? "auto" : "pixelated";
    frame.style.overflow = close ? "auto" : "hidden";
    frame.style.cursor = close ? "zoom-out" : "zoom-in";
  }

  function paint() {
    image.data.set(room.pixels);
    paintMoving(room, image.data, still ? 1.3 : performance.now() / 1000);
    context.putImageData(image, 0, 0);
  }

  // Goes to that point of the drawing, or back to all of it.
  function zoom(x, y) {
    close = !close;
    fit();
    frame.scrollTo(x * size - frame.clientWidth / 2, y * size - frame.clientHeight / 2);
  }

  frame.tabIndex = 0;
  frame.onclick = (event) => {
    if (!room) return;
    const box = canvas.getBoundingClientRect();
    zoom((event.clientX - box.left) / size, (event.clientY - box.top) / size);
  };
  frame.onkeydown = (event) => {
    if (room && event.key === "Enter") zoom(room.width / 2, room.height / 2);
  };

  // A big library takes a second or two, so it waits until the size stops changing.
  new ResizeObserver(() => {
    const now = `${frame.offsetWidth}x${frame.offsetHeight}`;
    if (now === shape) return;
    shape = now;
    clearTimeout(waiting);
    waiting = setTimeout(draw, room ? 200 : 30);
  }).observe(frame);

  if (!still) {
    new IntersectionObserver(([entry]) => (visible = entry.isIntersecting)).observe(frame);
    setInterval(() => { if (room && visible && !document.hidden) paint(); }, 125);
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
      const big = document.createElement("canvas"), times = Math.ceil(1600 / canvas.width), pen = big.getContext("2d");
      big.width = canvas.width * times;
      big.height = canvas.height * times;
      pen.imageSmoothingEnabled = false;
      pen.drawImage(canvas, 0, 0, big.width, big.height);
      return big.toDataURL("image/png").split(",")[1];
    },
  };
}

// The home page has its library in the HTML.
for (const frame of document.querySelectorAll("[data-library]")) {
  const light = matchMedia("(prefers-color-scheme: light)");
  const shown = showLibrary(frame, JSON.parse(frame.dataset.library), { day: light.matches });
  light.addEventListener("change", () => shown.set({ day: light.matches }));
}
