import { relation, s, table } from "../../packages/better-schemic/src/surreal"

export const User = table("aot_user", {
  active: s.boolean(),
  age: s.int(),
  name: s.string(),
}).stringIds()

export const Post = table("aot_post", {
  title: s.string(),
}).stringIds()

export const Wrote = relation("aot_wrote", {}).from(User).to(Post)

export const schemaDef = { posts: Post, users: User, wrote: Wrote }
