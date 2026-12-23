const config = {
  extends: ["@commitlint/config-conventional"],
  rules: {
    // Allow proper nouns/acronyms (e.g. MAL, Next.js, Neo-Brutalist) in Conventional Commit subjects
    "subject-case": [0],
    // Allow GitHub squash-merge bullet lists and Dependabot changelogs in commit bodies
    "body-max-line-length": [0],
    "header-max-length": [2, "always", 120],
  },
};

export default config;
