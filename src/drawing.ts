import life from "./library/life.page.js";
import moving from "./library/moving.page.js";
import pixels from "./library/pixels.page.js";
import room from "./library/room.page.js";
import show from "./library/show.page.js";
import sky from "./library/sky.page.js";
import things from "./library/things.page.js";
import weather from "./library/weather.page.js";

// The script that draws the library. The home page and the chat widget use the same one.
export const drawing = [pixels, things, room, sky, weather, life, moving, show].join("\n");
