/** A small pretend internet, so tests never touch the network. */
export const BAD_PAGE = `<!doctype html><html><head><title>Bakery</title></head><body>
<h1>Welcome</h1><h1>Our bread</h1><h4>Opening hours</h4>
<img src="/loaf.jpg"><img src="/shop.jpg"><img src="/line.png" alt="">
<p>Fresh bread every day.</p><script>const words = "should not be counted";</script>
<a href="/menu">Menu</a><a href="/gone">Old offers</a><a href="mailto:hi@bakery.example">Email</a>
</body></html>`;

export const GOOD_PAGE = `<!doctype html><html lang="en"><head>
<title>Corner Bakery: fresh sourdough in Austin</title>
<meta name="description" content="Fresh sourdough, pastries and coffee, baked every morning in Austin. Order online and collect from 7 am.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="canonical" href="https://good.example/"><meta property="og:title" content="Corner Bakery">
<meta property="og:image" content="https://good.example/a.jpg"></head><body>
<h1>Fresh sourdough in Austin</h1><h2>Menu</h2><img src="/a.jpg" alt="A sourdough loaf">
<p>${"We bake bread every morning. ".repeat(15)}</p><a href="/menu">Menu</a></body></html>`;

const DNS: Record<string, string[]> = {
  "bakery.example": ["93.184.216.34"],
  "good.example": ["93.184.216.34"],
  "sneaky.example": ["93.184.216.34"],
  "private.example": ["10.0.0.5"],
  "mixed.example": ["93.184.216.34", "169.254.169.254"],
};

const html = (body: string) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
const text = (body: string) => new Response(body, { headers: { "content-type": "text/plain" } });
const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });

export function fakeInternet() {
  const requested: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname === "cloudflare-dns.com") {
      const host = url.searchParams.get("name") ?? "";
      const answers = url.searchParams.get("type") === "A" ? (DNS[host] ?? []) : [];
      return Response.json({ Answer: answers.map((data) => ({ type: 1, data })) });
    }
    requested.push(url.toString());
    switch (url.host + url.pathname) {
      case "bakery.example/": return html(BAD_PAGE);
      case "bakery.example/menu": return html("<h1>Menu</h1>");
      case "bakery.example/loop": return redirect("/loop");
      case "bakery.example/huge": return html("x".repeat(3_000_000));
      case "bakery.example/file.pdf": return new Response("%PDF", { headers: { "content-type": "application/pdf" } });
      case "bakery.example/bots": return new Response("no", { status: 403 });
      case "good.example/": return html(GOOD_PAGE);
      case "good.example/menu": return html("<h1>Menu</h1>");
      case "good.example/robots.txt": return text("User-agent: *\nAllow: /\nSitemap: https://good.example/map.xml");
      case "sneaky.example/": return redirect("http://169.254.169.254/latest/meta-data");
      case "sneaky.example/dns": return redirect("https://private.example/admin");
      default: return new Response("not found", { status: 404 });
    }
  }) as typeof fetch;
  return { fetchImpl, requested };
}
