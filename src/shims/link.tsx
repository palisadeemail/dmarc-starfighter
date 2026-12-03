import type { AnchorHTMLAttributes, ReactNode } from "react";
import { SITE_URL } from "./site";

interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  href: string;
  children?: ReactNode;
  prefetch?: boolean;
  scroll?: boolean;
  replace?: boolean;
}

export function siteHref(href: string): string {
  const absolute = href.startsWith("/") ? `${SITE_URL}${href}` : href;
  if (!absolute.startsWith(SITE_URL)) return absolute;
  const url = new URL(absolute);
  url.searchParams.set("utm_source", "github");
  url.searchParams.set("utm_medium", "game");
  url.searchParams.set("utm_campaign", "dmarc-starfighter");
  return url.toString();
}

export default function Link({ href, children, prefetch, scroll, replace, ...rest }: LinkProps) {
  void prefetch;
  void scroll;
  void replace;
  return (
    <a href={siteHref(href)} {...rest}>
      {children}
    </a>
  );
}
