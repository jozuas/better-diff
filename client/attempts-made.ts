// What an attempt to post a review ends with, which has something told unless it isn't known yet what came
// of it.
interface Ends {
  told: object | undefined;
}

// The attempts to post reviews that a page's panels make, the end of each of which the panel that made it
// says, so that no other that hears of it from the workspace does, and those that one said the end of
// that heard of it so.
export interface AttemptsMade {
  // Makes the one with the ID.
  make: <End extends Ends>(id: string, post: () => Promise<End>) => Promise<End>;
  // Whether what came of the attempt with the ID, if any, is for whoever hears of it to say.
  isOthers: (id: string | null) => boolean;
  // Has it not be, as it's been said.
  said: (id: string) => void;
}

export function attemptsMade(): AttemptsMade {
  const made = new Set<string | null>();

  return {
    make: async (id, post) => {
      made.add(id);

      const end = await post();

      if (end.told === undefined) {
        made.delete(id);
      }

      return end;
    },
    isOthers: (id) => !made.has(id),
    said: (id) => {
      made.add(id);
    },
  };
}
