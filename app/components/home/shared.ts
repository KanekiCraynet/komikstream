import { chapterLabelShort, isCanonicalChapterId } from "~/lib/chapter-label";

export type HomeTopChapter = { slug: string; label: string; date?: string; isNew: boolean };

/** Structural shape of a home card row from the home loader. */
export type HomeCardItem = {
  id: string;
  slug: string;
  title: string;
  chapters: unknown;
  genres: unknown;
  updatedAt: string | Date;
  komikChapters: { chapterId: string }[];
  topChapters: HomeTopChapter[];
};

export type PopularItem = Pick<
  HomeCardItem,
  "id" | "slug" | "title" | "chapters" | "genres" | "komikChapters"
>;

export const labelChapter = (id: string) => chapterLabelShort(id);
export function chSlug(item: { komikChapters: { chapterId: string }[] }): string | undefined {
  const id = item.komikChapters[0]?.chapterId;
  return isCanonicalChapterId(id) ? id : undefined;
}
