# SParticle

SParticle is a browser-based image-to-particle portrait studio. Upload a photo and turn it into an interactive field of glowing particles that gather into the image, respond to pointer movement, and spring back into place.

## Run locally

Requirements: Node.js 18.17+ and npm.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Production build

```bash
npm run build
npm start
```

## Features in this first build

- Upload JPG, PNG, and WebP images (up to 18 MB).
- Browser-local image processing; no upload server or paid API.
- Particle portrait generation with an animated formation sequence.
- Pointer interaction: particles scatter away from the pointer and settle back.
- Live particle tuning drawer with saved settings.
- Export the current particle canvas as PNG.
- Responsive dark, cinematic interface.

## Technical foundation

- Next.js 14 / React 18 / TypeScript
- Canvas 2D particle renderer
- Client-side image sampling and spring-based particle motion

The particle rendering and interaction architecture is adapted from the two user-provided reference projects. SParticle's interface, upload workflow, branding, and application composition are its own.

## Notes

The initial renderer samples image luminance and uses a threshold to suppress bright background areas. For best portrait recognition, use a well-lit, high-contrast photograph with a darker or uncluttered background. The live controls let you adjust sampling density and background threshold for different images.
