import type { APIRoute, GetStaticPaths } from 'astro';
import { formatLlmsPage, markdownPages, markdownResponse, type LlmsPage } from '../lib/llms';

export const getStaticPaths: GetStaticPaths = async () => {
  const pages = await markdownPages();
  return pages.map(page => ({
    params: { slug: page.mdPath.replace(/^\/|\.md$/g, '') },
    props: { page },
  }));
};

export const GET: APIRoute = ({ props }) => {
  const { page } = props as { page: LlmsPage };
  return markdownResponse(formatLlmsPage(page));
};
