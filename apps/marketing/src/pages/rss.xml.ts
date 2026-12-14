import { getRssString } from "@astrojs/rss";
import { postMetadata } from "../lib/search";
import { getCollection } from "astro:content";
import type { APIContext } from "astro";

export async function GET(context: APIContext) {
  const posts = (await getCollection("blog")).sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
  const feed = await getRssString({
    title: "Nyx blog",
    description: "Release notes and engineering write-ups from the Nyx project.",
    site: context.site!,
    trailingSlash: true,
    items: posts.map((post) => {
      const { title, description } = postMetadata(post);
      return { title, description, pubDate: post.data.date, link: `/blog/${post.id}` };
    }),
    customData: "<language>en</language>",
  });
  // Astro generates both link and guid from the same URL. Preserve published
  // GUIDs so subscribers don't receive old posts again when links are normalized.
  const xml = feed.replace(/<link>([^<]+\/blog\/[^<]+)\/<\/link>/g, "<link>$1</link>");
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8" } });
}
