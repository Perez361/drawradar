import type { MetadataRoute } from 'next'

/** Lets people install DrawRadar like an app. On Android it is then also in the share menu. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'DrawRadar',
    short_name: 'DrawRadar',
    description: 'Football draw predictions, every day',
    start_url: '/',
    display: 'standalone',
    background_color: '#080d12',
    theme_color: '#0e1620',
    icons: [
      { src: '/icons/192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // What is shared arrives in public/sw.js.
    share_target: {
      action: '/check/shared',
      method: 'POST',
      enctype: 'multipart/form-data',
      params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'pictures', accept: ['image/*'] }] },
    },
  }
}
