# From the Curation

Kona has a "From the Curation" background (Customize panel, Alt+C on the new tab): a set of curated photos that
takes turns every 10 minutes. The photos live on the website, not in the app: adding one is a commit to `site/`,
with no new Kona build.

## How it works

- `site/wallpapers/curation.json` lists the photos: `{ file, tone, author, link }`.
- GitHub Pages publishes it at `https://ruben-acevedo.github.io/kona/wallpapers/curation.json` (workflow `pages.yml`, on every push to `site/` on `main`).
- Kona reads the list on startup and on opening a new tab (at most every 6 h) and keeps it in the settings. The photo on show comes from the clock (`CURATION_EVERY` in `renderer/app.js`), so every window shows the same one; the next one is loaded a minute ahead.
- The swatch only shows up in Customize once there is a photo. The credit ("Photo: Name") sits at the bottom left of the new tab and opens `link`.

## Adding photos

1. Pick landscape photos with a free license (Unsplash, Pexels) or your own. Note the author's name and the photo's page.
2. For each photo:
   ```bash
   npx electron scripts/add-wallpaper.js <photo> --author "Name" --link <photo page>
   ```
   The script shrinks the photo to 2560 px wide at most, saves it as `site/wallpapers/<NNN>.webp`, works out the tone and adds the entry. It refuses a link that is already there.
3. Check `git diff site/wallpapers/curation.json`, commit (`Add <n> photos to the curation`) and push to `main`. The site updates in about a minute.

To take a photo out: delete its `.webp` and its entry in `curation.json`.
