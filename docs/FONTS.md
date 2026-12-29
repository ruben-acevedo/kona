# Identify font

Select some text on a page, right click it and choose **Identify font**. A card shows three things:

- **Font:** the font drawn on your screen.
- **Weight:** the weight the site asked for. "Semibold 600" is a name and a number; a weight without a name of its own, like 650, shows only the number.
- **Size:** the size the site gave the text, in pixels. Your zoom doesn't change it.

Click the name to copy it, or **Copy as CSS** for all three as `font-family`, `font-weight` and `font-size`. The card stays open. The name is the one drawn on your screen ("Lato Black"); to load that font from Google Fonts, use the family's name from its page ("Lato").

**Google Fonts** shows up when the font is there, and opens its page in a background tab. Kona knows it from a list that comes with the app, so nothing is asked of Google before you click. A font added there after your version of Kona came out has no button yet. A weight with a font of its own ("Lato Black") opens its family's page (Lato).

## How it works

Kona asks Chromium, the engine that draws the page, which font it used for the text you clicked. It doesn't compare shapes or guess, so there is no "similar font" in the answer.

- It happens on your computer, also in private windows and without internet. Nothing about the page is sent anywhere.
- It only happens when you ask. Opening the menu reads nothing.
- If the selection has several fonts, you get the one where you clicked.
- If that piece of text mixes fonts (letters and emoji, for example), you get the one that draws the most characters.

## Why it can fail

"Couldn't identify this font" means Kona got no answer for that text. Kona says so instead of showing you the font of something else. It happens with:

- **PDFs.** The PDF viewer draws the text itself, and it isn't text on a page that Chromium can answer about. The item is in the menu, but the answer is always this message.
- **Text inside images.** A picture has no font, only pixels. That includes words selected with **Select text in image**: Kona lays them over the picture so you can copy them, and they don't have the picture's font.
- **Text that is gone.** The page removed or replaced the text, or covered the frame it was in, after you opened the menu. Select it again and retry.
- **A page that is busy.** If it doesn't answer within 3 seconds, Kona stops waiting. Try again when it has finished loading.
- **Closed components.** Some sites build parts of the page that are closed to outside scripts. You can select the text in them, but Kona can't reach it.

The item isn't in the menu at all when no text is selected, or inside a field you can type in.

## Why the name can be different from what the site asked for

Sites ask for a list of fonts, and you get what was really drawn:

- **The font isn't there.** If the first one isn't on your computer, or didn't load, Chromium moves on to the next. The same page can give another answer on another computer.
- **The site renamed it.** A site can load Inter and call it "Brand". Kona shows the name written inside the font file: Inter. If the file has no name, or only a dot or a copyright notice, as some foundries leave it, you see the site's own.
- **The weight has its own font.** Some families keep a weight in a separate font, so light text in Segoe UI shows up as "Segoe UI Light".

The weight is always the one the site asked for, even when the font doesn't have it and Chromium draws the closest one.

# Identify color

Right click anywhere on a page, on a photo, a video, a link or an empty area, and choose **Identify color**. The card shows the color of that point as HEX, RGB, HSL and OKLCH. Click a format to copy it; the card stays open, so you can copy more than one.

It is the color **on your screen**, not the one written in the site's code (selected text is the exception, [below](#contrast-of-selected-text)): on a photo you get the photo's pixel, and under a see-through layer you get the mix of both. The tint of selected text, your highlights and the marks of Find in page are left out (the loupe may still show them in an iframe that has its scripts off or is too busy to answer).

- It happens on your computer, also in private windows and without internet. Nothing about the page is sent anywhere.
- It only happens when you ask. Opening the menu reads nothing.
- On the edge of a letter you may get a blend of the letter and the background, because that is what the screen shows there.

The item isn't in the menu inside a field you can type in.

## Choosing the exact pixel

The target button in the card opens the **loupe**: the page stands still, videos and animations included, and a lens shows its pixels one by one, with the HEX of the one in the middle.

- Move it with the mouse or the arrow keys, 1 pixel at a time, or 10 with Shift.
- Click or press Enter to choose. The card comes back next to that point with its color. Nothing is copied until you ask.
- Esc goes back to where you were. Another tab, another page or another window size closes the loupe.

## Contrast of selected text

Right click selected text and the card shows two colors, the text's and its background's: choose one to see its formats. Below them, how readable the pair is, as a number from 1 to 21 and a word:

| | Normal text | Large text |
| --- | --- | --- |
| **Low** | below 4.5 | below 3 |
| **Good** | from 4.5 | from 3 |
| **Excellent** | from 7 | from 4.5 |

These are the limits of WCAG 2, levels AA and AAA. Large text is 24 px, or 18.66 px in bold, in the site's size, whatever your zoom.

- **The text's color is the one the site asked for,** because the edges of thin letters blend with what is behind them. A link may have another color while the pointer is on it, and that is the one you get. If it is see-through, you get the color it makes on that background.
- **The background is the most common color behind the letters.** Kona takes the selected letters out for an instant to see it.
- **Background varies** means the rating itself (Low, Good, Excellent) changes from one part of the background to another, like over a photo or a gradient. The number is always the worst part's.
- **Try** shows up when the contrast is Low: the nearest color with the same hue that would be Good. Over an uneven background it only shows up if it would be Good everywhere. It doesn't show up on text the site fades, because the new color would be faded too.

"Couldn't measure the contrast of this text" means no single color draws it, or something changes it on the way to your screen: letters filled with a gradient or a picture, a filter, a blend, a layer over the text, a box faded together with its text, or words selected inside an image. You get the color of the point you clicked instead.

## Why the color can fail

"Couldn't read this page" means Kona got no image of the page. It happens with:

- **A page that is busy.** If it doesn't answer within 3 seconds, Kona stops waiting. Try again when it has finished loading.
- **A page that is gone.** The tab closed or crashed after you opened the menu.
- **Selected text in a PDF.** The PDF viewer paints the selection itself and Kona can't take it out, so it doesn't answer with the wrong color. Click on an empty part of the PDF first.
- **Selected text in a frame with its scripts turned off.** Some sites embed parts that way, and Kona can't take the selection's tint out of them.

**Protected video** (Netflix, Prime Video and others) is different: Windows may give Kona a black image instead of the picture, and Kona has no way to know. If a color comes out black on one of those, that is why.

# Image info

Right click an image and choose **Image info**. The card shows:

- **Real size:** the pixels of the file. If the site offers the image in several resolutions, it's the one your browser chose.
- **Size on page:** the size the site shows it at, in pixels. Your zoom doesn't change it, and empty space the site leaves around the image doesn't count.
- **File size:** the weight of the image file.
- **Format:** the format of the file you received, whatever its address says. A `photo.png` that is really a WebP shows up as WebP.

What Kona can't know isn't in the card. An SVG without a size of its own, or too big to draw at its size, has no real size, for example, and an image still loading has no real size or file size yet.

Kona reads the copy the page already has. It doesn't download the image again, and nothing about it is sent anywhere, also in private windows. It only happens when you ask.

**Save as PNG** and **Save as JPG** make a copy for the programs that don't open WebP or AVIF, at the image's real size, except for an SVG. The format the file already has isn't offered, and neither is any while the image is still loading. "Save image as…", in the menu, still saves the original file.

- A JPG can't be see-through: those parts become white. A PNG keeps them.
- Of an animation, the first frame is saved.
- An SVG is saved at the size the page shows it, and whole, even if the page cuts part of it. When that size can't be known, it's saved at its own.
- If Kona can't get the whole file from the page, the buttons aren't there.

The item is only in the menu of images. A picture a site puts in the background of something else, through its CSS, isn't one.

## Why the image can fail

"Couldn't read this image" means Kona found no image to tell about. It happens with:

- **An image that didn't load.** The site shows a broken image, or hasn't loaded it yet.
- **An image that is gone.** The page changed or removed it after you opened the menu, as galleries do. Right click it again.
- **A page that is busy.** If it doesn't answer within 3 seconds, Kona stops waiting. Try again when it has finished loading.
- **Closed components.** Some sites build parts of the page that are closed to outside scripts. Kona can't reach the images in them.

# Style guide

Right click an empty area of a page and choose **Style guide**, or type **>** and "Style guide" in the address bar. The sidebar lists the colors and the fonts the whole page uses, from the most used to the least. Click a color to copy its HEX, or a font to copy its name. The first 24 colors are shown; **Show all** brings the rest.

**Copy all as CSS** copies every color and font as numbered variables (`--color-1`, `--font-1`), also the colors "Show all" would bring.

## Colors in the Style guide

These are the colors **the site declares**, not the ones on your screen (for those, use [Identify color](#identify-color)):

- **What counts:** the text, backgrounds, borders and icons of everything you could see by scrolling the page, including parts that are components, and iframes of the same site. The colors of a gradient count too. Fields and buttons the site left as the browser draws them don't add its grays (where the site chose exactly the same gray for a field's border, a placeholder, a disabled field or the selected option of a list, it can't be told apart and is left out too).
- **What doesn't:** colors inside photos and videos, shadows, hidden parts (a closed menu, for example), and iframes of other sites, like ads.
- **The order** is by how many elements use each color, not by how much room it takes: the page's background is one element.
- Colors that are almost the same are kept apart. A see-through color has 8 digits, and the last two are how solid it is.

## Fonts in the Style guide

These are the fonts **really drawn**, as in [Identify font](#identify-font), with the weights the site asks for and the sizes it gives, in pixels.

- **Each name is written in its own font.** A font that doesn't have those letters, like one of icons, that would need a download to write them, or that the page only uses condensed or expanded, has its name in Kona's font.
- **What counts** is the same text as for the colors, and the icons a site writes with a font.
- **The order** is by how many elements use each font. If a piece of text mixes fonts, the one that draws the most characters counts.
- Kona asks once per style and alphabet, not once per element, so a font that only draws a stray character may not be listed. In an element with more than 20 separate pieces of text, it looks at the first 20.

To do it, Kona adds an invisible element to the page for an instant, and takes it away.

## While the Style guide is open

The Style guide stays open while you use the page and the tabs, and follows them: another tab or another address is read again. If the same page changed, click **Refresh**. Close it with the sidebar button or Alt+Z; Esc goes back to the sidebar, and once more closes it.

It happens on your computer, also in private windows and without internet. Nothing about the page is sent anywhere, and nothing is read until you open it.

## Why the Style guide can fail

"Couldn't read this page" means Kona got nothing from it. It happens with:

- **PDFs, pictures, feeds and text files** opened on their own, and the source code of a page. Their colors and fonts are the browser's, not a site's.
- **A page that didn't open,** or one Kona blocked as dangerous.
- **A page that is busy.** If it doesn't answer within 3 seconds, Kona stops waiting. Click **Refresh** when it has finished loading.

"Kona couldn't read the whole page" shows up with the list when a very big page takes more than 3 seconds, uses more than 2,000 colors or 100 fonts, or has a part Kona can't look at: you get what was read until then.

Some colors and fonts never show up:

- **Closed components.** Some sites build parts of the page that are closed to outside scripts.
- **Some icons.** One kept in a file apart only counts by the color the page gives it, a few drawn once and reused may count as black, and a picture (PNG, or an SVG used as an image) counts as a photo.
- **What isn't there yet.** Parts a site only loads as you scroll count after they load: scroll, then click **Refresh**.
