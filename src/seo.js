// Easy Shop SEO: dynamic meta, canonical, Open Graph, JSON-LD structured data.
// Side-effect module loaded via vite plugin transform on main.jsx.
const SITE = "https://esyshopbd.site";
const NAME = "Easy Shop";
const LOGO = "https://qrvcadycvttwrgnbrtza.supabase.co/storage/v1/object/public/easyshop-media/site/1790172811746-zxgmq3w7wgf.png";
const DEFAULT_DESC = "Easy Shop — সারা বাংলাদেশে ক্যাশ অন ডেলিভারিতে অনলাইন শপিং। প্রিমিয়াম ঘড়ি, Rope Belt ও আরও অনেক পণ্য সেরা দামে। ৳2000+ অর্ডারে ডেলিভারি ফ্রি। Online shopping in Bangladesh with Cash on Delivery.";
const NOINDEX = ["/admin", "/cart", "/checkout", "/order-success", "/search", "/track-order", "/account"];
const PAGE_META = {
  "/": ["Easy Shop — বাংলাদেশে ক্যাশ অন ডেলিভারিতে অনলাইন শপিং | Online Shopping BD", DEFAULT_DESC],
  "/products": ["সব পণ্য | Easy Shop — Online Shopping in Bangladesh", "Easy Shop-এর সব পণ্য একসাথে দেখুন — প্রিমিয়াম ঘড়ি, Rope Belt ও আরও অনেক কিছু। সারা বাংলাদেশে ক্যাশ অন ডেলিভারি, ৳2000+ অর্ডারে ফ্রি ডেলিভারি।"],
  "/about": ["আমাদের সম্পর্কে | Easy Shop", "Easy Shop সম্পর্কে জানুন — বাংলাদেশে বিশ্বস্ত অনলাইন শপিং, ক্যাশ অন ডেলিভারি ও সারা দেশে হোম ডেলিভারি।"],
  "/contact": ["যোগাযোগ | Easy Shop", "Easy Shop-এর সাথে যোগাযোগ করুন — ফোন 01917866583, Facebook Page @esyshop.site। সারা বাংলাদেশে ক্যাশ অন ডেলিভারি।"],
  "/faq": ["সাধারণ জিজ্ঞাসা (FAQ) | Easy Shop", "অর্ডার, ডেলিভারি চার্জ, ক্যাশ অন ডেলিভারি ও রিটার্ন সম্পর্কে সাধারণ প্রশ্নের উত্তর — Easy Shop।"],
  "/privacy": ["প্রাইভেসি পলিসি | Easy Shop", "Easy Shop প্রাইভেসি পলিসি — আপনার তথ্য কীভাবে সুরক্ষিত রাখা হয়।"],
  "/terms": ["শর্তাবলী | Easy Shop", "Easy Shop-এর ব্যবহারের শর্তাবলী।"],
  "/return-policy": ["রিটার্ন পলিসি | Easy Shop", "Easy Shop রিটার্ন ও রিফান্ড পলিসি — পণ্য ফেরতের নিয়ম জানুন।"],
};
const clean = (s, n = 160) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
function setMeta(attr, key, content) {
  if (!content) return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) { el = document.createElement("meta"); el.setAttribute(attr, key); document.head.appendChild(el); }
  el.setAttribute("content", content);
}
function setCanonical(url) {
  let el = document.head.querySelector('link[rel="canonical"]');
  if (!el) { el = document.createElement("link"); el.rel = "canonical"; document.head.appendChild(el); }
  el.href = url;
}
function setJsonLd(id, data) {
  let el = document.getElementById(id);
  if (!data) { el?.remove(); return; }
  if (!el) { el = document.createElement("script"); el.type = "application/ld+json"; el.id = id; document.head.appendChild(el); }
  el.textContent = JSON.stringify(data);
}
const orgLd = {
  "@context": "https://schema.org", "@type": "OnlineStore", name: NAME, url: SITE + "/", logo: LOGO, image: LOGO,
  description: DEFAULT_DESC, telephone: "+8801917866583", email: "esyshop@gmail.com",
  address: { "@type": "PostalAddress", addressCountry: "BD" },
  sameAs: ["https://www.facebook.com/esyshop.site"],
  contactPoint: { "@type": "ContactPoint", telephone: "+8801917866583", contactType: "customer service", areaServed: "BD", availableLanguage: ["bn", "en"] },
};
const siteLd = {
  "@context": "https://schema.org", "@type": "WebSite", name: NAME, url: SITE + "/", inLanguage: "bn-BD",
  publisher: { "@type": "Organization", name: NAME, logo: { "@type": "ImageObject", url: LOGO } },
  potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: SITE + "/search?q={search_term_string}" }, "query-input": "required name=search_term_string" },
};
function productInfo() {
  const h1 = document.querySelector("h1");
  const name = clean(h1?.textContent, 120);
  if (!name || name === NAME) return null;
  const bodyText = document.body?.innerText || "";
  const priceMatch = bodyText.match(/৳\s?([\d,]+)/);
  const price = priceMatch ? priceMatch[1].replace(/,/g, "") : null;
  const img = document.querySelector("main img, img");
  const descEl = [...document.querySelectorAll("p")].map(p => clean(p.textContent)).filter(t => t.length > 60).sort((a, b) => b.length - a.length)[0];
  const inStock = /In Stock|স্টকে আছে/i.test(bodyText);
  return { name, price, image: img?.src || LOGO, description: descEl || `${name} — সেরা দামে কিনুন Easy Shop থেকে। সারা বাংলাদেশে ক্যাশ অন ডেলিভারি, পণ্য হাতে পেয়ে টাকা দিন।`, inStock };
}
function apply() {
  const path = location.pathname.replace(/\/+$/, "") || "/";
  const url = SITE + (path === "/" ? "/" : path);
  const noindex = NOINDEX.some(p => path === p || path.startsWith(p + "/"));
  setMeta("name", "robots", noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1");
  setCanonical(url);
  setJsonLd("ld-org", orgLd);
  setJsonLd("ld-site", siteLd);
  let title, desc, image = LOGO, type = "website";
  if (path.startsWith("/product/")) {
    const p = productInfo();
    if (!p) return false;
    title = `${p.name}${p.price ? ` — মাত্র ৳${Number(p.price).toLocaleString("en-US")}` : ""} | Easy Shop`;
    desc = clean(`${p.description} দাম${p.price ? ` ৳${Number(p.price).toLocaleString("en-US")}` : ""}, সারা বাংলাদেশে ক্যাশ অন ডেলিভারি।`, 160);
    image = p.image; type = "product";
    setJsonLd("ld-product", {
      "@context": "https://schema.org", "@type": "Product", name: p.name, image: [p.image], description: desc,
      brand: { "@type": "Brand", name: NAME }, url,
      offers: p.price ? { "@type": "Offer", url, priceCurrency: "BDT", price: p.price, availability: p.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock", itemCondition: "https://schema.org/NewCondition", seller: { "@type": "Organization", name: NAME }, shippingDetails: { "@type": "OfferShippingDetails", shippingRate: { "@type": "MonetaryAmount", value: "101", currency: "BDT" }, shippingDestination: { "@type": "DefinedRegion", addressCountry: "BD" } } } : undefined,
    });
    setJsonLd("ld-breadcrumb", { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE + "/" },
      { "@type": "ListItem", position: 2, name: "Products", item: SITE + "/products" },
      { "@type": "ListItem", position: 3, name: p.name, item: url }] });
  } else {
    setJsonLd("ld-product", null); setJsonLd("ld-breadcrumb", null);
    const m = PAGE_META[path];
    title = m ? m[0] : `${NAME} — Online Shopping in Bangladesh`;
    desc = m ? m[1] : DEFAULT_DESC;
  }
  document.title = title;
  document.documentElement.lang = "bn";
  setMeta("name", "description", desc);
  setMeta("property", "og:type", type);
  setMeta("property", "og:title", title);
  setMeta("property", "og:description", desc);
  setMeta("property", "og:url", url);
  setMeta("property", "og:image", image);
  setMeta("property", "og:locale", "bn_BD");
  setMeta("name", "twitter:card", "summary_large_image");
  setMeta("name", "twitter:title", title);
  setMeta("name", "twitter:description", desc);
  setMeta("name", "twitter:image", image);
  // Alt text for images missing it (accessibility + image SEO)
  document.querySelectorAll("img:not([alt]), img[alt='']").forEach(img => { img.alt = clean(img.closest("a,article,div")?.querySelector("h1,h2,h3")?.textContent, 100) || `${NAME} product`; });
  return true;
}
let tries = 0;
function schedule() {
  tries = 0;
  const tick = () => { if (apply() || ++tries > 20) return; setTimeout(tick, 400); };
  tick();
}
addEventListener("popstate", schedule);
const push = history.pushState.bind(history);
history.pushState = (...a) => { push(...a); schedule(); };
if (document.readyState === "loading") addEventListener("DOMContentLoaded", schedule); else schedule();
