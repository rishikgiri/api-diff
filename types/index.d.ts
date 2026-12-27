/**
 * Compares two OpenAPI 3 documents and says what breaks for the people who use the API.
 * @param {Json} before
 * @param {Json} after
 * @returns {Change[]} Breaking changes first.
 */
export function diffApis(before: Json, after: Json): Change[];
export type Context = {
    before: Json;
    after: Json;
    operation: string;
    out: Change[];
};
export type Level = "breaking" | "warning" | "info";
export type Change = {
    level: Level;
    operation: string;
    where: string;
    message: string;
};
export type Json = any;
