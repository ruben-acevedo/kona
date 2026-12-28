# Identify font

Select some text on a page, right click it and choose **Identify font**. A card shows three things:

- **Font:** the font drawn on your screen.
- **Weight:** the weight the site asked for. "Semibold 600" is a name and a number; a weight without a name of its own, like 650, shows only the number.
- **Size:** the size the site gave the text, in pixels. Your zoom doesn't change it.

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
- **The site renamed it.** A site can load Inter and call it "Brand". Kona shows the name written inside the font file: Inter. If the file has no name, you see the site's own.
- **The weight has its own font.** Some families keep a weight in a separate font, so light text in Segoe UI shows up as "Segoe UI Light".

The weight is always the one the site asked for, even when the font doesn't have it and Chromium draws the closest one.

# Identify color

Right click anywhere on a page, on a photo, a video, a link or an empty area, and choose **Identify color**. The card shows the color of that point as HEX, RGB, HSL and OKLCH. Click a format to copy it; the card stays open, so you can copy more than one.

It is the color **on your screen**, not the one written in the site's code: on a photo you get the photo's pixel, and under a see-through layer you get the mix of both. The tint of selected text, your highlights and the marks of Find in page are left out.

- It happens on your computer, also in private windows and without internet. Nothing about the page is sent anywhere.
- It only happens when you ask. Opening the menu reads nothing.
- On the edge of a letter you may get a blend of the letter and the background, because that is what the screen shows there.

The item isn't in the menu inside a field you can type in.

## Why the color can fail

"Couldn't read this page" means Kona got no image of the page. It happens with:

- **A page that is busy.** If it doesn't answer within 3 seconds, Kona stops waiting. Try again when it has finished loading.
- **A page that is gone.** The tab closed or crashed after you opened the menu.
- **Selected text in a PDF.** The PDF viewer paints the selection itself and Kona can't take it out, so it doesn't answer with the wrong color. Click on an empty part of the PDF first.
- **Selected text in a frame with its scripts turned off.** Some sites embed parts that way, and Kona can't take the selection's tint out of them.

**Protected video** (Netflix, Prime Video and others) is different: Windows may give Kona a black image instead of the picture, and Kona has no way to know. If a color comes out black on one of those, that is why.
