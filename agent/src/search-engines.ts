/** Search engines, and websites that fetch other pages. The first turn automated browsers away, and the second would learn where the user's jobs go. */
const ENGINES = /(^|\.)(bing\.com|duckduckgo\.com|search\.yahoo\.com|search\.brave\.com|startpage\.com|ecosia\.org|qwant\.com|mojeek\.com|yandex\.(com|ru)|search\.seznam\.cz|baidu\.com|marcia\.cc|priv\.au)$|^(www\.)?google\.[a-z.]{2,6}$|(^|\.)searx?(ng)?\./;
const FETCHERS = /^r\.jina\.ai$|^s\.jina\.ai$|(^|\.)(12ft\.io|allorigins\.win|corsproxy\.io|codetabs\.com|dhr\.wtf)$/;
/** Google's other services live under the same name, so only its search counts. */
const GOOGLE_SEARCH = /^\/(search|webhp|url)?$/;

export function isSearchEngine(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { hostname, pathname } = new URL(address);
  if (FETCHERS.test(hostname)) return true;
  return ENGINES.test(hostname) && (!hostname.includes("google.") || GOOGLE_SEARCH.test(pathname));
}

export const NOT_AN_ENGINE = "Not opened: search engines turn automated browsers away, and no other website should fetch pages for this job. Use the search tool. If there is none, or it has run out, open the website itself and look there, or finish and say what could not be found.";
