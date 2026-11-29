/* SUPERIO-X — configuración (datos puros, sin dependencias). */
window.App = window.App || {};

window.App.config = {
  SCROLL_INTERVAL: 5000,
  NEWS_REFRESH_INTERVAL: 5 * 60 * 1000,
  
  NEWS_API_KEY: "pub_796c919420794643ac9e6c0ca7d56bb3",
  NEWS_DATA_KEY: "pub_796c919420794643ac9e6c0ca7d56bb3",
  
  SOURCE_DEFS: [
    { name: "CNN NEWS", id: "cnn", logo: "https://i.postimg.cc/W3CkJYqB/CNN-Icon-3.png" },
    { name: "BBC NEWS", id: "bbc-news", logo: "https://i.postimg.cc/8zxQ9hWc/BBC-Icon-4.jpg" },
    { name: "FOX NEWS", id: "fox-news", logo: "https://i.postimg.cc/Pr8MKYtm/Fox-News-iddva7w3aa-1.png" },
    { name: "REUTERS", id: "reuters", logo: "https://i.postimg.cc/022zyq4g/Reuters-Icon-6.jpg" },
    { name: "THE NEW YORK TIMES", id: "the-new-york-times", logo: "https://i.postimg.cc/zDdJpHdb/The-New-York-Times-id81od-Iq-JS-0.png" },
    { name: "THE GUARDIÁN", id: "the-guardian-uk", logo: "https://i.postimg.cc/FsMXny07/IMG-8246.png" },
    { name: "AL JAZEERA", id: "al-jazeera-english", logo: "https://i.postimg.cc/sD9bKkfp/Al-Jazeera-English-id-OL4BHNd3-3.jpg" },
    { name: "BLOOMBERG", id: "bloomberg", logo: "https://i.postimg.cc/kGywFdNm/Bloomberg-id-AWDu-TNUP-0.jpg" },
    { name: "WALL STREET JOURNAL", id: "the-wall-street-journal", logo: "https://i.postimg.cc/YqnzpRd2/The-Wall-Street-Journal-id-Nmpv-ANb-O-0.jpg" },
    { name: "WASHINGTON POST", id: "the-washington-post", logo: "https://i.postimg.cc/SRZCxQ7g/Washington-Post-Icon-6.jpg" },
    { name: "TECHCRUNCH", id: "techcrunch", logo: "https://i.postimg.cc/Tw0Wt2sB/Tech-Crunch-id-Vk6h-Lxtx-0.png" },
    { name: "CBS NEWS", id: "cbs-news", logo: "https://i.postimg.cc/L575WJ3D/CBS-News-id-A6Ug3KLm-0.jpg" },
    { name: "NBC NEWS", id: "nbc-news", logo: "https://i.postimg.cc/J0y4j1Ch/NBC-News-id-BJr2qu-GN-0.jpg" }
  ]
};

window.App.config.SOURCE_BY_ID = Object.fromEntries(
  window.App.config.SOURCE_DEFS.map(s => [s.id, s])
);

window.App.config.SOURCE_MEDIA = {
  "bbc-news": { liveEmbed: "https://www.youtube-nocookie.com/embed/live_stream?channel=UC16niRr50-MSBwiO3YDb3RA&autoplay=0&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1", liveUrl: "https://www.youtube.com/channel/UC16niRr50-MSBwiO3YDb3RA/live", videoEmbed: "https://www.youtube-nocookie.com/embed/live_stream?channel=UC16niRr50-MSBwiO3YDb3RA&autoplay=0&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1" },
  "cnn": { liveEmbed: "https://www.youtube-nocookie.com/embed/live_stream?channel=UCupvZG-5ko_eiXAupbDfxWw&autoplay=0&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1", liveUrl: "https://www.youtube.com/cnn/live", videoEmbed: "https://www.youtube-nocookie.com/embed/live_stream?channel=UCupvZG-5ko_eiXAupbDfxWw&autoplay=0&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1" },
  "fox-news": { liveEmbed: "https://www.youtube-nocookie.com/embed/_Cx7h_7OHzA?autoplay=0&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1", liveUrl: "https://www.youtube.com/watch?v=_Cx7h_7OHzA", videoEmbed: "https://www.youtube-nocookie.com/embed/_Cx7h_7OHzA?autoplay=0&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1" },
  "reuters": { liveEmbed: "https://www.youtube-nocookie.com/embed/_ThBykut6LU?autoplay=0&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1", liveUrl: "https://www.youtube.com/watch?v=_ThBykut6LU", videoEmbed: "https://www.youtube-nocookie.com/embed/_ThBykut6LU?autoplay=0&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1" },
  "al-jazeera-english": { liveEmbed: "https://www.youtube-nocookie.com/embed/live_stream?channel=UCNye-wNBqNL5ZzHSJj3l8Bg&autoplay=0&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1", liveUrl: "https://www.youtube.com/aljazeeraenglish", videoEmbed: "https://www.youtube-nocookie.com/embed/live_stream?channel=UCNye-wNBqNL5ZzHSJj3l8Bg&autoplay=0&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1" },
  "bloomberg": { liveEmbed: "https://www.youtube-nocookie.com/embed/iEpJwprxDdk?autoplay=0&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1", liveUrl: "https://www.youtube.com/watch?v=iEpJwprxDdk", videoEmbed: "https://www.youtube-nocookie.com/embed/iEpJwprxDdk?autoplay=0&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1" },
  "cbs-news": { liveEmbed: "https://www.youtube-nocookie.com/embed/9M3K1NwZhGs?autoplay=0&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1", liveUrl: "https://www.youtube.com/watch?v=9M3K1NwZhGs", videoEmbed: "https://www.youtube-nocookie.com/embed/9M3K1NwZhGs?autoplay=0&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1" },
  "nbc-news": { liveEmbed: "https://www.youtube-nocookie.com/embed/live_stream?channel=UCeY0bbntWzzVIaj2z3QigXg&autoplay=0&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1", liveUrl: "https://www.youtube.com/@NBCNews/live", videoEmbed: "https://www.youtube-nocookie.com/embed/live_stream?channel=UCeY0bbntWzzVIaj2z3QigXg&autoplay=0&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1" },
  "the-new-york-times": {},
  "the-guardian-uk": {},
  "the-wall-street-journal": {},
  "the-washington-post": {},
  "techcrunch": {}
};