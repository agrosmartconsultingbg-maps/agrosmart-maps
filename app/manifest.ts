import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Агро Смарт Консултинг",
    short_name: "Агро Смарт",
    description: "Карта на ниви и дневник на обработки",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f4f0e8",
    theme_color: "#e8b923",
    lang: "bg",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
