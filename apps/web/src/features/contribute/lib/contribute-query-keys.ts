export const cardSubmissionsKeys = {
  root: ["card-submissions"] as const,
  all: (userId: string) => ["card-submissions", userId] as const,
  detail: (userId: string, id: string) => ["card-submissions", userId, "detail", id] as const,
  missingImages: (userId: string) => ["card-submissions", userId, "missing-images"] as const,
  summary: (userId: string) => ["card-submissions", userId, "summary"] as const,
  forCandidate: (candidateCardId: string) =>
    ["card-submissions", "candidate", candidateCardId] as const,
} as const;
