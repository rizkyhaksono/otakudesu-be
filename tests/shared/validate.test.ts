import { describe, expect, test } from "bun:test";
import { ValidationError } from "@/lib/shared/errors";
import { assertSlug } from "@/lib/shared/env";
import {
  chapterNumberSchema,
  genreIdsSchema,
  genreSlugsSchema,
  pageSchema,
  parse,
  slugSchema,
} from "@/lib/shared/validate";

describe("assertSlug", () => {
  test("rejects traversal and separators", () => {
    for (const value of ["..", "../etc", "a/b", "", "  ", "-leading"]) {
      expect(() => assertSlug(value)).toThrow(ValidationError);
    }
  });

  test("accepts ordinary slugs", () => {
    expect(assertSlug("slime-s4-sub-indo")).toBe("slime-s4-sub-indo");
    expect(assertSlug("one_piece2")).toBe("one_piece2");
  });
});

describe("param schemas", () => {
  test("page must be a positive integer", () => {
    expect(parse(pageSchema, "3", "page")).toBe(3);
    expect(() => parse(pageSchema, "-1", "page")).toThrow(ValidationError);
    expect(() => parse(pageSchema, "abc", "page")).toThrow(ValidationError);
  });

  test("chapter numbers may be fractional but not negative", () => {
    expect(parse(chapterNumberSchema, "43", "chapter")).toBe(43);
    expect(parse(chapterNumberSchema, "43.5", "chapter")).toBe(43.5);
    expect(() => parse(chapterNumberSchema, "-1", "chapter")).toThrow(ValidationError);
  });

  test("slug schema mirrors assertSlug", () => {
    expect(() => parse(slugSchema, "../x", "slug")).toThrow(ValidationError);
  });
});

describe("genre lists", () => {
  test("one genre or several, in a stable order without repeats", () => {
    expect(parse(genreSlugsSchema, "action", "genre")).toEqual(["action"]);
    expect(parse(genreSlugsSchema, "comedy, action,comedy", "genre")).toEqual(["action", "comedy"]);
    expect(parse(genreIdsSchema, "28,12", "genre")).toEqual([12, 28]);
  });

  test("rejects bad entries and more than the limit", () => {
    for (const value of ["", "action,", "../etc", "a,b,c,d,e,f"]) {
      expect(() => parse(genreSlugsSchema, value, "genre")).toThrow("Invalid genre");
    }
    expect(() => parse(genreIdsSchema, "28,x", "genre")).toThrow("Invalid genre");
  });
});
