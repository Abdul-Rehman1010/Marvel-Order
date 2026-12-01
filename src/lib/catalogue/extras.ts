/**
 * Per-title extras (NEXT_LEVEL_PLAN.md §4.2). Data only, keyed by catalogue id.
 *
 * - `recap`: "What you need to know" if you skip the title. The skip confirmation (package 2.2)
 *   shows it behind a "Reveal (spoilers for this title)" toggle. Package 3.2 wrote one for each of
 *   the 15 recommended titles the Essential path skips (the owner's list of 2026-12-01). They keep
 *   to well-known plot points later titles build on; the owner should read them once.
 *
 * Package 5.2 adds `postCredits`, `characters` and `trailerYouTubeId` here.
 */
export type TitleExtras = {
  /** A short spoiler recap of what later titles rely on. Plain text, one or two short paragraphs. */
  recap?: string;
};

export const EXTRAS: Readonly<Record<string, TitleExtras>> = {
  "incredible-hulk": {
    recap:
      "Bruce Banner, on the run from General Thaddeus \"Thunderbolt\" Ross, looks for a cure for the Hulk. Soldier Emil Blonsky takes a super-soldier serum and gamma radiation, becomes the Abomination and is beaten by the Hulk in Harlem. Scientist Samuel Sterns gets some of Banner's blood in a head wound and starts to change. At the end Tony Stark visits Ross about a team being put together.",
  },
  "iron-man-2": {
    recap:
      "Tony Stark refuses to hand the Iron Man suit to the government while the palladium in his chest reactor slowly poisons him. Ivan Vanko (Whiplash), son of Howard Stark's old partner, attacks him with help from rival Justin Hammer. Rhodey takes a suit and becomes War Machine. Natasha Romanoff is introduced, undercover for S.H.I.E.L.D., and Tony builds a new element from his father's notes to replace the palladium. Nick Fury tells him about the Avengers Initiative.",
  },
  thor: {
    recap:
      "Odin banishes Thor to Earth for his arrogance, without his power or his hammer Mjolnir, until he proves himself worthy. His brother Loki learns he is a Frost Giant adopted by Odin, schemes for the throne and falls into the void at the end. Thor meets Jane Foster and S.H.I.E.L.D.'s Agent Coulson, and Clint Barton appears. After the credits Nick Fury shows Erik Selvig the Tesseract, with Loki influencing Selvig.",
  },
  "iron-man-3": {
    recap:
      "After the Battle of New York, Tony Stark has anxiety attacks. The terrorist called the Mandarin turns out to be an actor, Trevor Slattery, fronting for Aldrich Killian, whose Extremis treatment lets people regenerate and burn. Pepper is exposed to Extremis and cured. At the end Tony has the shrapnel removed from his chest and destroys his suits, but says he is still Iron Man.",
  },
  "thor-dark-world": {
    recap:
      "Jane Foster absorbs the Aether, an Infinity Stone, which the Dark Elf Malekith wants in order to plunge the universe into darkness. Frigga, Thor and Loki's mother, is killed. Loki seems to die helping Thor, but at the end he is alive and ruling Asgard disguised as Odin. After the credits the Aether, the Reality Stone, is left with the Collector.",
  },
  "ant-man": {
    recap:
      "Scott Lang, a thief just out of prison, is recruited by Hank Pym, the first Ant-Man, to wear the shrinking suit and stop Darren Cross selling the Yellowjacket suit. Scott shrinks into the Quantum Realm and comes back, which Hank's wife Janet never did. He also fights Sam Wilson, who later recruits him. At the end Hank shows his daughter Hope van Dyne a Wasp suit of her own.",
  },
  "guardians-2": {
    recap:
      "Peter Quill meets his father Ego, a Celestial who planted seedlings across planets to remake the universe as himself; the Guardians destroy him, and Yondu dies saving Peter. Gamora and Nebula begin to reconcile, Mantis joins the team, and Groot is now a child. After the credits Ayesha of the Sovereign creates a being she names Adam.",
  },
  "spider-man-homecoming": {
    recap:
      "Peter Parker, back in Queens after Civil War, wants to be an Avenger; Tony Stark mentors him and gives him a suit. He stops Adrian Toomes, the Vulture, who sells weapons built from alien salvage and turns out to be the father of Peter's date, Liz. Peter turns down a place on the Avengers, and Aunt May discovers he is Spider-Man.",
  },
  "captain-marvel": {
    recap:
      "In 1995 Carol Danvers, a U.S. Air Force pilot who got her powers from an engine powered by the Tesseract, learns that the Kree raised her as a soldier and that the Skrulls they fight are refugees; she helps the Skrulls, led by Talos, find a new home. Young Nick Fury loses an eye, names the Avengers Initiative after her call sign, and keeps the pager he uses at the end of Infinity War. Monica Rambeau appears as a child.",
  },
  hawkeye: {
    recap:
      "Kate Bishop, a young archer inspired by Clint Barton, gets caught up with the Tracksuit Mafia, and Clint teaches her while trying to get home for Christmas. Maya Lopez (Echo) blames Ronin, Clint's former identity, for her father's death. Yelena Belova comes after Clint, believing he caused Natasha's death. Wilson Fisk, the Kingpin, is revealed to be behind the Tracksuit Mafia, and Maya turns on him at the end.",
  },
  "ms-marvel": {
    recap:
      "Kamala Khan, a Pakistani-American teenager in Jersey City who idolises Captain Marvel, gets light-based powers from a bangle that belonged to her great-grandmother, and learns her family's history from the Partition of India. She is found to be a mutant, and in the final scene she swaps places with Carol Danvers, which leads into The Marvels.",
  },
  "love-and-thunder": {
    recap:
      "Gorr the God Butcher uses the Necrosword to kill gods. Jane Foster, who has cancer, wields Mjolnir as the Mighty Thor; she dies after the final battle and goes to Valhalla. Gorr's wish brings his daughter back to life, and Thor takes her in as his own. After the credits Zeus sends his son Hercules after Thor.",
  },
  "guardians-3": {
    recap:
      "Rocket is badly wounded and the Guardians fight to save him, learning his past as an experiment of the High Evolutionary. Adam Warlock appears, and the Gamora from 2014 is with the Ravagers. At the end the team splits up: Quill goes home to Earth to see his grandfather, Rocket leads a new Guardians, and Mantis, Nebula and Drax go their own ways.",
  },
  "origins-wolverine": {
    recap:
      "Logan and his half-brother Victor Creed fight through a century of wars before joining William Stryker's team. Logan has adamantium bonded to his skeleton in Stryker's Weapon X programme and fights Weapon XI, a mutilated Wade Wilson. At the end Stryker shoots Logan in the head with adamantium bullets, which wipes his memory.",
  },
  "the-wolverine": {
    recap:
      "Logan, haunted by Jean Grey's death, goes to Japan, where the dying Yashida, whose life he saved at Nagasaki, wants his healing power. Logan protects Yashida's granddaughter Mariko; in the final fight his adamantium claws are cut off, leaving his bone claws. In a scene two years later, Charles Xavier and Magneto meet him at an airport about a threat to all mutants.",
  },
};

/** The recap for a title, if one has been written. */
export function recapOf(contentId: string): string | undefined {
  return EXTRAS[contentId]?.recap?.trim() || undefined;
}
