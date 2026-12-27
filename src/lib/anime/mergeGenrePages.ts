type GenrePage<Item, Paging> = { anime: Item[]; pagination: Paging | false };

/**
 * One page of "anime in any of these genres", built from the same page of each
 * genre. A title listed by several of them is kept only under the first genre it
 * has, so it appears once across all pages, not just within this one.
 */
const mergeGenrePages = <
  Item extends { genres: { slug: string | undefined }[] },
  Paging extends { last_visible_page: number },
>(
  genres: string[],
  pages: GenrePage<Item, Paging>[],
): GenrePage<Item, Paging> => {
  const lastPage = (page: GenrePage<Item, Paging>) => (page.pagination ? page.pagination.last_visible_page : 0);

  return {
    anime: pages.flatMap(({ anime }, index) => {
      const earlier = genres.slice(0, index);
      return anime.filter((item) => !item.genres.some(({ slug }) => slug && earlier.includes(slug)));
    }),
    pagination: pages.reduce((longest, page) => (lastPage(page) > lastPage(longest) ? page : longest)).pagination,
  };
};

export default mergeGenrePages;
