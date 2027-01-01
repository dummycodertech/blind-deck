// >>> CONCEPT SYNONYM EXPANSION MAP (0ms ZERO-LATENCY FALLBACK)
// Maps casual player intent phrases to pack concepts, themes, and sample keywords.
export const CONCEPT_SYNONYM_MAP: Readonly<Record<string, readonly string[]>> = {
  // Regional & cultural vibes
  desi: ["indian", "india", "bollywood", "ipl", "cricket", "street food", "masala", "biryani"],
  indian: ["desi", "ipl", "cricket", "masala", "biryani", "dosa", "paneer", "3 idiots"],
  india: ["desi", "ipl", "cricket", "masala", "biryani", "pav bhaji"],
  bollywood: ["movies", "indian", "3 idiots", "desi", "cinema", "films"],
  hollywood: ["movies", "blockbusters", "cinema", "superheroes", "films"],
  japan: ["anime", "manga", "shonen", "spirited away", "tokyo"],
  europe: ["football", "soccer", "champions league", "real madrid", "barcelona"],

  // Sports intents
  cricket: ["ipl", "batter", "bowler", "wicketkeeper", "dhoni", "kohli", "rohit"],
  ipl: ["cricket", "rcb", "csk", "mi", "t20", "desi"],
  soccer: ["football", "world cup", "messi", "ronaldo", "goals", "pitch"],
  football: ["soccer", "world cup", "messi", "ronaldo", "pitch"],
  athletes: ["sports", "ipl", "football", "soccer", "cricket", "legends"],
  sport: ["sports", "cricket", "ipl", "football", "soccer"],
  goat: ["legends", "messi", "ronaldo", "kohli", "dhoni", "classic"],
  worldcup: ["football", "soccer", "cricket", "legends"],
  t20: ["ipl", "cricket", "india"],

  // Food & cravings intents
  hungry: ["food", "snacks", "fast food", "pizza", "burger", "biryani", "milkshake"],
  eat: ["food", "snacks", "fast food", "dessert", "milkshake", "street food"],
  food: ["fast food", "snacks", "burgers", "pizza", "biryani", "milkshake"],
  cravings: ["fast food", "late night", "snacks", "milkshake", "dessert", "chocolate"],
  craving: ["fast food", "late night", "snacks", "milkshake", "dessert"],
  "late night": ["fast food", "snacks", "pizza", "fries", "milkshake", "shawarma"],
  midnight: ["fast food", "late night", "snacks", "pizza", "milkshake"],
  snack: ["fast food", "fries", "nuggets", "nachos", "tacos"],
  snacks: ["fast food", "fries", "nuggets", "nachos", "street food"],
  spicy: ["fast food", "masala", "peri-peri", "wings", "biryani", "chilli"],
  sweet: ["milkshake", "dessert", "chocolate", "ice cream", "caramel", "cake"],
  dessert: ["milkshake", "sweet", "chocolate", "soft serve", "lava cake", "apple pie"],
  desserts: ["milkshake", "sweet", "chocolate", "dessert", "mango"],
  drink: ["milkshake", "drinks", "chocolate", "espresso", "mango"],
  drinks: ["milkshake", "sweet", "dessert", "espresso"],
  shake: ["milkshake", "chocolate", "vanilla", "strawberry", "mango"],
  streetfood: ["fast food", "pav bhaji", "dosa", "shawarma", "desi"],
  "street food": ["fast food", "pav bhaji", "dosa", "shawarma", "paneer"],
  burger: ["fast food", "fries", "cheeseburger", "chicken"],
  pizza: ["fast food", "pepperoni", "margherita", "garlic bread"],

  // Combat, fighting & clash intents
  fighting: ["anime", "superheroes", "animals", "avengers", "battle", "clash"],
  fight: ["anime", "superheroes", "animals", "avengers", "battle"],
  battle: ["anime", "superheroes", "animals", "avengers", "fighting", "clash"],
  clash: ["attack vs defend", "anime", "superheroes", "animals", "battle"],
  vs: ["anime", "superheroes", "animals", "battle", "clash"],
  war: ["avengers", "villains", "anime", "battle", "superheroes"],
  survival: ["animals", "predators", "attack", "battle", "chaos"],
  scary: ["villains", "animals", "predators", "cobra", "shark", "avengers"],
  villains: ["defeat the avengers", "avengers", "frieza", "madara", "sukuna", "superheroes"],
  villain: ["defeat the avengers", "avengers", "villains", "anime", "superheroes"],
  powers: ["superheroes", "anime", "marvel", "dc", "shonen"],
  magic: ["anime", "superheroes", "sorcerer", "doctor strange", "gojo"],
  strongest: ["anime", "superheroes", "animals", "legends", "goat"],
  "attack vs defend": ["anime", "animals", "superheroes", "avengers", "battle"],

  // Pop culture, movies, comics & gaming
  comics: ["superheroes", "marvel", "dc", "avengers", "batman", "spider-man"],
  comic: ["superheroes", "marvel", "dc", "avengers"],
  marvel: ["superheroes", "avengers", "iron man", "spider-man", "thor", "hulk"],
  dc: ["superheroes", "batman", "superman", "wonder woman", "flash"],
  manga: ["anime", "shonen", "naruto", "luffy", "goku", "gojo"],
  shonen: ["anime", "manga", "goku", "naruto", "luffy", "bleach"],
  ninja: ["anime", "naruto", "sasuke", "kakashi"],
  film: ["movies", "cinema", "blockbusters", "superhero movie"],
  films: ["movies", "cinema", "classics", "hollywood"],
  cinema: ["movies", "films", "blockbusters", "superhero movie"],
  watchlist: ["movies", "classics", "interstellar", "inception"],
  games: ["gta", "gaming", "video games", "open world"],
  gaming: ["gta", "video games", "open world", "heist"],
  "video games": ["gta", "gaming", "open world", "heist"],
  speed: ["gta", "hypercar", "cars", "racing", "flash", "cheetah"],
  racing: ["gta", "cars", "tokyo drift", "muscle coupe", "hypercar"],
  cars: ["gta", "tokyo drift", "cars 2", "muscle", "hypercar"],
  crime: ["gta", "heist", "godfather", "goodfellas", "pulp fiction"],
  heist: ["gta", "crime", "vault", "casino"],

  // Nostalgia, chaos & lifestyle
  nostalgia: ["movies", "superheroes", "anime", "football", "fast food", "classics"],
  childhood: ["movies", "superheroes", "anime", "toy story", "fast food"],
  classic: ["movies", "ipl", "football", "superheroes"],
  "90s": ["movies", "football", "anime", "superheroes", "matrix", "jurassic park"],
  "2000s": ["movies", "ipl", "football", "anime", "dark knight", "3 idiots"],
  icons: ["ipl", "football", "superheroes", "anime", "movies"],
  funny: ["chaos", "milkshake", "animals", "dream life", "trap"],
  chaos: ["milkshake", "animals", "dream life", "trap", "funny"],
  cursed: ["milkshake", "animals", "fast food", "trap"],
  wild: ["animals", "nature", "predators", "wildlife"],
  nature: ["animals", "wildlife", "predators", "elephant", "tiger"],
  life: ["dream life", "career", "home", "travel", "money"],
  money: ["budget", "dream life", "gta", "heist", "career"],
  budget: ["build gta", "build a superhero movie", "dream life", "defeat the avengers"],
  briefcase: ["build gta", "build a superhero movie", "dream life", "defeat the avengers"],
  travel: ["dream life", "mountains", "beach", "road trips"],
  career: ["dream life", "founder", "remote", "studio"],
  friends: ["chaos", "movies", "fast food", "dream life", "cricket"],
  party: ["fast food", "milkshake", "chaos", "ipl", "movies"],
};

export function expandConceptTerms(rawQuery: string): string[] {
  const normalized = rawQuery.toLowerCase().trim();
  if (normalized.length === 0) {
    return [];
  }

  const expanded = new Set<string>();

  // Phrase matches first (e.g., "late night", "attack vs defend", "street food").
  for (const [key, terms] of Object.entries(CONCEPT_SYNONYM_MAP)) {
    if (key.includes(" ") && normalized.includes(key)) {
      for (const term of terms) {
        expanded.add(term);
      }
    }
  }

  // Token matches for single keywords.
  const tokens = normalized
    .split(/[^a-z0-9]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  for (const token of tokens) {
    const direct = CONCEPT_SYNONYM_MAP[token];
    if (direct !== undefined) {
      for (const term of direct) {
        expanded.add(term);
      }
    }
  }

  return Array.from(expanded);
}
