import { postDateFromQuery } from "@openrift/shared/printing-post-date";
import type { PostImageAspect, PostImageLabel } from "@openrift/shared/printing-post-image";
import { POST_IMAGE_ASPECTS, POST_IMAGE_LABELS } from "@openrift/shared/printing-post-image";

import { POST_DATE_NONE } from "@/features/admin/lib/admin-search-values";

export interface PostComposerSearch {
  slides: string;
  label?: PostImageLabel;
  aspect?: PostImageAspect;
  date?: string;
}

function readLabel(value: unknown): PostImageLabel | undefined {
  return POST_IMAGE_LABELS.find((label) => label === value);
}

function readDate(value: unknown): string | undefined {
  return value === POST_DATE_NONE ? POST_DATE_NONE : postDateFromQuery(value);
}

function readAspect(value: unknown): PostImageAspect | undefined {
  return Object.keys(POST_IMAGE_ASPECTS).find((aspect) => aspect === value) as
    | PostImageAspect
    | undefined;
}

export function validatePostComposerSearch(search: Record<string, unknown>): PostComposerSearch {
  const result: PostComposerSearch = {
    slides: typeof search.slides === "string" ? search.slides : "",
  };
  const label = readLabel(search.label);
  if (label !== undefined) {
    result.label = label;
  }
  const aspect = readAspect(search.aspect);
  if (aspect !== undefined) {
    result.aspect = aspect;
  }
  const date = readDate(search.date);
  if (date !== undefined) {
    result.date = date;
  }
  return result;
}
