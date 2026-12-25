import { priors } from "./priors";
import type { Entry } from "./types";
// Distinct strong terms score 3, supporting terms 1.
export const rules = [
  [
    "AI / LLMs & Agents",
    "ai|llms?|agents?|rag|gpt|chatgpt|prompt engineering|embeddings?|transformers?|claude",
    "prompt|evals?|benchmarks?|inference",
  ],
  [
    "Software Engineering & Coding",
    "coding|javascript|typescript|python|rust|git|sql|sqlite|programming|docker|backend|react|debugging|software engineering",
    "code|database|api|testing|developer",
  ],
  [
    "Data Science, ML & Math",
    "data science|statistics|probability|math|machine learning|ml|algebra|calculus|regression|bayes|pandas",
    "data|matrix|distribution|variance",
  ],
  [
    "Jobs, Career & Remote Work",
    "jobs?|career|remote work|interviews?|hiring|resume|internships?|recruiters?",
    "salary|remote|work|positions",
  ],
  [
    "Startups, Business & Marketing",
    "startups?|business|marketing|founders?|saas|sales|entrepreneurship|branding",
    "revenue|growth|pitch",
  ],
  [
    "Finance, Investing & Crypto",
    "finance|investing|stocks?|crypto|bitcoin|mutual funds?|etfs?|taxes|budgeting|portfolio",
    "money|returns|interest",
  ],
  [
    "India — History, Politics & Culture",
    "india|indian|delhi|mauryan|mughal|independence movement|lok sabha",
    "culture|history|politics",
  ],
  [
    "Telugu, Film & Entertainment",
    "telugu|tollywood|cinema|films?|movies?|screenplay",
    "actor|trailer|director",
  ],
  [
    "Entertainment, Humor & Memes",
    "memes?|humou?r|funny|comedy|jokes?|satire|lol",
    "laugh|hilarious",
  ],
  [
    "Health, Fitness & Wellness",
    "fitness|health|workouts?|wellness|sleep|nutrition|yoga|exercise|strength training",
    "diet|running|muscle",
  ],
  [
    "Science, Tech & Gadgets",
    "science|physics|space|nasa|astronomy|gadgets?|smartphones?|laptops?|robotics|telescope",
    "tech|battery|camera",
  ],
  [
    "Education, Books & Learning",
    "education|books?|learning|courses?|reading list|study|tutorials?|university",
    "lessons?|school|library",
  ],
  [
    "Productivity, Tools & Websites",
    "productivity|tools?|websites?|shortcuts?|notion|obsidian|automation|workflow",
    "apps?|focus|tasks?",
  ],
  [
    "Design, UI & Creativity",
    "design|ui|ux|figma|typography|illustration|creativity|fonts?",
    "layout|color|icons?",
  ],
  [
    "Sports & Cricket",
    "sports?|cricket|football|ipl|tennis|soccer|wickets?|basketball",
    "match|team|score",
  ],
  [
    "Travel, Food & Lifestyle",
    "travel|food|recipes?|cooking|itinerary|hiking|lifestyle|restaurants?|tourism",
    "trip|flights?|hotel",
  ],
  [
    "Self-Improvement, Life & Philosophy",
    "philosophy|self-improvement|habits?|stoicism|mindset|meditation|life lessons?|discipline",
    "life|wisdom|purpose",
  ],
  [
    "News, World & Society",
    "news|world affairs|society|elections?|climate|geopolitics|diplomacy|united nations",
    "global|policy|world",
  ],
] as const;
const terms = rules.map(([, a, b]) =>
  [a, b].map((s) => new RegExp("\\b(?:" + s + ")\\b", "gi")),
);
export const mediaCategory = "Media Posts — Little / No Text";
export function classify(item: Pick<Entry, "title" | "text" | "handle">) {
  const body = (item.title + " " + item.text)
    .replace(/https?:\/\/\S+|Quoted:\n/gi, "")
    .trim()
    .toLowerCase();
  if (!body) return { category: mediaCategory, tags: [] as string[] };
  const prior = priors[item.handle.toLowerCase()];
  const ranked = terms
    .map(([strong, weak], i) => ({
      category: rules[i][0],
      score:
        3 * new Set(body.match(strong)).size +
        new Set(body.match(weak)).size +
        (prior?.[0] === i ? prior[1] : 0) +
        (i === 7 && /[\u0c00-\u0c7f]/.test(body) ? 2 : 0),
    }))
    .sort((a, b) => b.score - a.score);
  return {
    category: ranked[0].score ? ranked[0].category : "Misc",
    tags: ranked
      .slice(1)
      .filter((r) => r.score >= 3)
      .map((r) => r.category),
  };
}
