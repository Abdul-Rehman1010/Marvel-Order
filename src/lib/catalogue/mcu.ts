// Marvel Cinematic Universe, in release order. Policy: release chain (see engine/graph.ts).
import { movie, series, special } from "./build";
import type { ContentItem } from "./types";

export const mcu: ContentItem[] = [
  movie("iron-man", "Iron Man", "2008-05-02", 126, "Phase One", "Iron Man (2008 film)", "Tony Stark transforms captivity and guilt into the first modern armored hero.", "The launch point of the MCU: it establishes Stark technology, S.H.I.E.L.D., and the promise of the Avengers Initiative."),
  movie("incredible-hulk", "The Incredible Hulk", "2008-06-13", 112, "Phase One", "The Incredible Hulk (film)"),
  movie("iron-man-2", "Iron Man 2", "2010-05-07", 124, "Phase One", "Iron Man 2"),
  movie("thor", "Thor", "2011-05-06", 115, "Phase One", "Thor (film)"),
  movie("captain-america-first-avenger", "Captain America: The First Avenger", "2011-07-22", 124, "Phase One", "Captain America: The First Avenger"),
  movie("avengers", "The Avengers", "2012-05-04", 143, "Phase One", "The Avengers (2012 film)", "Earth's emerging heroes unite against a threat no single champion can stop.", "Pays off every Phase One introduction; watching it early would expose the team, the Tesseract, and several character outcomes."),
  movie("iron-man-3", "Iron Man 3", "2013-05-03", 130, "Phase Two", "Iron Man 3"),
  movie("thor-dark-world", "Thor: The Dark World", "2013-11-08", 112, "Phase Two", "Thor: The Dark World"),
  movie("winter-soldier", "Captain America: The Winter Soldier", "2014-04-04", 136, "Phase Two", "Captain America: The Winter Soldier"),
  movie("guardians-1", "Guardians of the Galaxy", "2014-08-01", 121, "Phase Two", "Guardians of the Galaxy (film)"),
  movie("age-of-ultron", "Avengers: Age of Ultron", "2015-05-01", 141, "Phase Two", "Avengers: Age of Ultron"),
  movie("ant-man", "Ant-Man", "2015-07-17", 117, "Phase Two", "Ant-Man (film)"),
  movie("civil-war", "Captain America: Civil War", "2016-05-06", 147, "Phase Three", "Captain America: Civil War"),
  movie("doctor-strange", "Doctor Strange", "2016-11-04", 115, "Phase Three", "Doctor Strange (2016 film)", "A brilliant surgeon discovers the mystic arts and a reality beyond conventional science.", "Introduces sorcery, the Masters of the Mystic Arts, and rules that later multiverse stories build upon."),
  movie("guardians-2", "Guardians of the Galaxy Vol. 2", "2017-05-05", 137, "Phase Three", "Guardians of the Galaxy Vol. 2"),
  movie("spider-man-homecoming", "Spider-Man: Homecoming", "2017-07-07", 133, "Phase Three", "Spider-Man: Homecoming"),
  movie("thor-ragnarok", "Thor: Ragnarok", "2017-11-03", 130, "Phase Three", "Thor: Ragnarok"),
  movie("black-panther", "Black Panther", "2018-02-16", 134, "Phase Three", "Black Panther (film)"),
  movie("infinity-war", "Avengers: Infinity War", "2018-04-27", 149, "Phase Three", "Avengers: Infinity War"),
  movie("ant-man-wasp", "Ant-Man and the Wasp", "2018-07-06", 118, "Phase Three", "Ant-Man and the Wasp"),
  movie("captain-marvel", "Captain Marvel", "2019-03-08", 123, "Phase Three", "Captain Marvel (film)"),
  movie("endgame", "Avengers: Endgame", "2019-04-26", 181, "Phase Three", "Avengers: Endgame"),
  movie("far-from-home", "Spider-Man: Far From Home", "2019-07-02", 129, "Phase Three", "Spider-Man: Far From Home"),
  series("wandavision", "WandaVision", "2021-01-15", [30, 37, 33, 35, 42, 38, 38, 47, 50], true, "Phase Four", {
    wikiTitle: "WandaVision",
    summary: "Wanda and Vision inhabit a reality that shifts through television history while grief presses against its edges.",
    lore: "Required before Multiverse of Madness: it establishes Wanda's grief, power evolution, and the Darkhold thread.",
    episodeTitles: ["Filmed Before a Live Studio Audience", "Don't Touch That Dial", "Now in Color", "We Interrupt This Program", "On a Very Special Episode…", "All-New Halloween Spooktacular!", "Breaking the Fourth Wall", "Previously On", "The Series Finale"],
  }),
  series("falcon-winter-soldier", "The Falcon and the Winter Soldier", "2021-03-19", [50, 49, 53, 51, 60, 53], true, "Phase Four", {
    wikiTitle: "The Falcon and the Winter Soldier",
    lore: "Required before Brave New World: it resolves the ownership and meaning of Captain America's shield.",
    episodeTitles: ["New World Order", "The Star-Spangled Man", "Power Broker", "The Whole World Is Watching", "Truth", "One World, One People"],
  }),
  series("loki-1", "Loki — Season 1", "2021-06-09", [51, 54, 42, 48, 51, 46], true, "Phase Four", {
    wikiTitle: "Loki season 1",
    lore: "The foundation of the TVA and branching-timeline logic that drives the Multiverse Saga.",
    episodeTitles: ["Glorious Purpose", "The Variant", "Lamentis", "The Nexus Event", "Journey into Mystery", "For All Time. Always."],
  }),
  movie("black-widow", "Black Widow", "2021-07-09", 134, "Phase Four", "Black Widow (2021 film)"),
  series("what-if-1", "What If…? — Season 1", "2021-08-11", [34, 32, 32, 36, 33, 34, 32, 31, 36], false, "Phase Four", {
    wikiTitle: "What If...? season 1",
    lore: "Optional multiverse anthology positioned after Loki opens the door to branching realities.",
  }),
  movie("shang-chi", "Shang-Chi and the Legend of the Ten Rings", "2021-09-03", 132, "Phase Four", "Shang-Chi and the Legend of the Ten Rings"),
  { ...movie("eternals", "Eternals", "2021-11-05", 156, "Phase Four", "Eternals (film)"), required: false, lore: "Optional cosmic history: it expands the MCU's ancient mythology but does not gate the required road to Doomsday." },
  // Moved here from the Street-Level saga and made required for Doomsday (owner, 2026-12-01). The
  // id is unchanged, so saved progress keeps working. Echo (Street-Level) still requires it.
  series("hawkeye", "Hawkeye", "2021-11-24", [49, 51, 44, 42, 46, 61], true, "Phase Four", {
    wikiTitle: "Hawkeye",
    summary: "Clint Barton teams with skilled young archer Kate Bishop when a threat connected to his past disrupts Christmas in New York.",
    lore: "Required for Doomsday. In release order after Eternals, it carries the Avengers' consequences into New York and leads on to Echo in the Street-Level saga.",
    episodeTitles: ["Never Meet Your Heroes", "Hide and Seek", "Echoes", "Partners, Am I Right?", "Ronin", "So This Is Christmas?"],
  }),
  movie("no-way-home", "Spider-Man: No Way Home", "2021-12-17", 148, "Phase Four", "Spider-Man: No Way Home"),
  series("moon-knight", "Moon Knight", "2022-03-30", [47, 53, 51, 51, 47, 44], false, "Phase Four", {
    wikiTitle: "Moon Knight (miniseries)",
    recommendation: "Developer's recommendation: optional, but highly recommended because this show is absolutely GOATED.",
    requires: [], // no prerequisites: it can be watched at any time
    episodeTitles: ["The Goldfish Problem", "Summon the Suit", "The Friendly Type", "The Tomb", "Asylum", "Gods and Monsters"],
  }),
  {
    ...movie("multiverse-of-madness", "Doctor Strange in the Multiverse of Madness", "2022-05-06", 126, "Phase Four", "Doctor Strange in the Multiverse of Madness", "Doctor Strange crosses unstable realities when a new traveler's power attracts a relentless threat.", "Requires X-Men (2000) to establish Charles Xavier, the mutant team, and the legacy continuity before the MCU directly engages with alternate Marvel universes."),
    alsoRequires: ["xmen-2000"],
  },
  series("ms-marvel", "Ms. Marvel", "2022-06-08", [50, 50, 47, 47, 45, 50], true, "Phase Four", {
    wikiTitle: "Ms. Marvel (miniseries)",
    lore: "Required before The Marvels: introduces Kamala Khan, her family, and the origin of her cosmic connection.",
    episodeTitles: ["Generation Why", "Crushed", "Destined", "Seeing Red", "Time and Again", "No Normal"],
  }),
  movie("love-and-thunder", "Thor: Love and Thunder", "2022-07-08", 119, "Phase Four", "Thor: Love and Thunder"),
  series("i-am-groot-1", "I Am Groot — Season 1", "2022-08-10", [5, 5, 5, 5, 5], false, "Phase Four", {
    wikiTitle: "I Am Groot",
    episodeTitles: ["Groot's First Steps", "The Little Guy", "Groot's Pursuit", "Groot Takes a Bath", "Magnum Opus"],
  }),
  series("she-hulk", "She-Hulk: Attorney at Law", "2022-08-18", [38, 30, 31, 35, 31, 35, 34, 36, 38], false, "Phase Four", { wikiTitle: "She-Hulk: Attorney at Law" }),
  special("werewolf-by-night", "Werewolf by Night", "2022-10-07", 53, "Phase Four", "Werewolf by Night (TV special)"),
  movie("wakanda-forever", "Black Panther: Wakanda Forever", "2022-11-11", 161, "Phase Four", "Black Panther: Wakanda Forever"),
  special("guardians-holiday", "The Guardians of the Galaxy Holiday Special", "2022-11-25", 44, "Phase Four", "The Guardians of the Galaxy Holiday Special"),
  movie("quantumania", "Ant-Man and the Wasp: Quantumania", "2023-02-17", 125, "Phase Five", "Ant-Man and the Wasp: Quantumania"),
  movie("guardians-3", "Guardians of the Galaxy Vol. 3", "2023-05-05", 150, "Phase Five", "Guardians of the Galaxy Vol. 3"),
  series("secret-invasion", "Secret Invasion", "2023-06-21", [55, 58, 43, 38, 38, 38], false, "Phase Five", {
    wikiTitle: "Secret Invasion (miniseries)",
    episodeTitles: ["Resurrection", "Promises", "Betrayed", "Beloved", "Harvest", "Home"],
  }),
  series("i-am-groot-2", "I Am Groot — Season 2", "2023-09-06", [5, 5, 5, 5, 5], false, "Phase Five", {
    wikiTitle: "I Am Groot",
    episodeTitles: ["Are You My Groot?", "Groot Noses Around", "Groot's Snow Day", "Groot's Sweet Treat", "Groot and the Great Prophecy"],
  }),
  series("loki-2", "Loki — Season 2", "2023-10-05", [47, 50, 55, 49, 56, 59], true, "Phase Five", {
    wikiTitle: "Loki season 2",
    lore: "Completes the TVA's transformation and defines the structure protecting the wider multiverse.",
    episodeTitles: ["Ouroboros", "Breaking Brad", "1893", "Heart of the TVA", "Science/Fiction", "Glorious Purpose"],
  }),
  movie("the-marvels", "The Marvels", "2023-11-10", 105, "Phase Five", "The Marvels"),
  series("what-if-2", "What If…? — Season 2", "2023-12-22", [33, 31, 29, 31, 32, 31, 30, 31, 34], false, "Phase Five", { wikiTitle: "What If...? season 2" }),
  series("agatha", "Agatha All Along", "2024-09-18", [40, 44, 39, 44, 49, 50, 37, 49, 43], true, "Phase Five", {
    wikiTitle: "Agatha All Along (miniseries)",
    lore: "Required for Doomsday: continues WandaVision's magical consequences and expands the rules surrounding witches and power.",
  }),
  series("what-if-3", "What If…? — Season 3", "2024-12-22", [32, 31, 33, 31, 34, 32, 31, 36], false, "Phase Five", { wikiTitle: "What If...? season 3" }),
  series("friendly-spider-man-1", "Your Friendly Neighborhood Spider-Man — Season 1", "2025-01-29", [32, 31, 30, 31, 32, 30, 31, 32, 31, 34], false, "Phase Five", { wikiTitle: "Your Friendly Neighborhood Spider-Man" }),
  movie("brave-new-world", "Captain America: Brave New World", "2025-02-14", 118, "Phase Five", "Captain America: Brave New World"),
  movie("thunderbolts", "Thunderbolts*", "2025-05-02", 127, "Phase Five", "Thunderbolts*"),
  series("ironheart", "Ironheart", "2025-06-24", [48, 50, 45, 47, 50, 54], false, "Phase Five", { wikiTitle: "Ironheart (miniseries)" }),
  movie("fantastic-four-first-steps", "The Fantastic Four: First Steps", "2025-07-25", 115, "Phase Six", "The Fantastic Four: First Steps"),
  series("eyes-of-wakanda", "Eyes of Wakanda", "2025-08-01", [31, 28, 30, 32], false, "Phase Six", { wikiTitle: "Eyes of Wakanda" }),
  series("marvel-zombies", "Marvel Zombies", "2025-09-24", [33, 35, 36, 38], false, "Phase Six", { wikiTitle: "Marvel Zombies (TV series)" }),
  series("wonder-man", "Wonder Man", "2026-01-27", [35, 36, 33, 38, 40, 37, 41, 44], false, "Phase Six", { wikiTitle: "Wonder Man (miniseries)" }),
  movie("brand-new-day", "Spider-Man: Brand New Day", "2026-07-31", 136, "Phase Six", "Spider-Man: Brand New Day"),
  series("visionquest", "VisionQuest", "2026-10-14", [53, 45, 52, 48, 46, 54, 62, 68], true, "Phase Six", {
    wikiTitle: "VisionQuest (miniseries)",
    summary: "Vision's story continues in the final chapter of the trilogy begun by WandaVision.",
    lore: "Required for Doomsday: the final chapter of the WandaVision trilogy.",
    episodeTitles: ["No Strings", "Theseus", "Reboot", "Malware", "Firewall", "Deadlock", "Immolation", "Forever"],
  }),
  series("friendly-spider-man-2", "Your Friendly Neighborhood Spider-Man — Season 2", "2026-11-01", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], false, "Phase Six", {
    wikiTitle: "Your Friendly Neighborhood Spider-Man season 2",
    dataPending: true,
  }),
  // The finale of the Doomsday mission (package 3.1, src/lib/missions.ts). Its runtime is not
  // announced: 0 here, shown as "TBD", and it is still one tickable unit. It also needs the last
  // required X-Men film, so it unlocks exactly when the whole readiness set is cleared.
  {
    ...movie(
      "avengers-doomsday",
      "Avengers: Doomsday",
      "2026-12-18",
      0,
      "Phase Six",
      "Avengers: Doomsday",
      "Every road ends here: the Avengers and their allies from across the multiverse face Victor von Doom.",
      "The mission finale. It needs every title in Doomsday readiness, MCU and X-Men alike, and opens on its release day.",
    ),
    alsoRequires: ["deadpool-wolverine"],
  },
];
