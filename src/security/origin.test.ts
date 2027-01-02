import { expect, it } from "vitest";
import { validOrigin } from "./access-db";

it.each(["https://hub.example","https://127.0.0.1:3443"])("accepts origin %s", value => {
  expect(validOrigin(value)).toBe(true);
});

it.each([undefined,"https://","http://hub.example","https://hub.example/",
  "https://hub.example/path","https://user@hub.example","https://hub.example?test",
  "https://hub.example#test"])("rejects invalid origin %s", value => {
  expect(validOrigin(value)).toBe(false);
});
