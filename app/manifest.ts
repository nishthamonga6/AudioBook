import type { MetadataRoute } from "next";

/** Lets phones and computers install VoxBook like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "VoxBook",
    short_name: "VoxBook",
    description: "Turn your files into audiobooks with a different voice for every speaker.",
    start_url: "/library",
    scope: "/",
    display: "standalone",
    background_color: "#101114",
    theme_color: "#101114",
    categories: ["books", "entertainment"],
    icons: [
      { src: "/icons/192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
