# Review

Testing the whole flow.

## Import

- It so happens that a song I used [下坠 by 一口甜](https://music.youtube.com/watch?v=nor_-bD_Qgo) had only one instance of lyrics found, and they were in traditional script. There is a button "Convert to Simplified", but it should only appear when the text in the editor contains any non-simplified characters. Moreover, ideally it should be sorted when the lyrics are first found(?).

- I've also tried another song [摩登天后 (纯享版) - It's a Bomb](https://music.youtube.com/watch?v=ria1-QpteCQ). The lyrics couldn't be found in the current source, but I've found them [on another site with timestamps](https://www.kugeci.com/song/jHSBG6Lp) – would be nice to include another source or at least allow the upload of a lrc file (or both!).

- In a sequence like that, when another song is fetched using a YouTube link and there are no lyrics to be reviewed, a new audio file is attached as "song media", but old lyrics stay in the editor. Fetching new song should probably remove all the previous state, preceded by a warning popup.

- In the event there is only one version of lyrics to review, buttons like "Set as A", "Compare in B", "Hide" shouldn't be visible.

### After lyrics are fetched and selected

- The main thing I think I should be able to do is to group the song into parts like verses and choruses, but it's not obvious how to do that. "Prepare Whisper timing" just below "Import from YouTube" seems a little out of place and allows me only to use a local model. What if I wanted to do this by ear? I can't seem to be able to play the audio – would be great to have a similar player like in the Timing section somewhere near the "Song media" indicator.

- Oops, I pressed a little "x" in the "Song media" selector which was previously prefilled with the fetched file – it should be easy to undo (now I've noticed it's not undoable, but it doesn't have to be, a small action button to reload cached file, maybe looking like a text hint/link would be enough).

#### Transcription

- Pressing "Compare with lyrics" seems to open a screen dialog which might be useful when grouping lyrics, but the name doesn't seem to be that well fitting. But for some reason clicking the blue button closes the screen and then I need to press "Review alignment" to go back and review the transcription.

- In this view "Compare audio with pasted lyrics", I see that there is a line "detected from audio", so I try pressing "Listen" – nothing happens. I press "Review insertion" and for some reason it opens one more nested view, but here I notice that the length is suspiciously short – "0:00.000–0:00.880" so maybe that's why I don't hear anything?

- Okay, going back. "Acknowledge uncertain and unmatched lyrics" – what does it mean and how can I review it anyway?

### Review with AI

Button "Review with AI" is disabled – a label says "Configure a translation provider to request suggestions", but I can't do it anywhere on that screen and before the project is created, can I?

### Summary

- So, in conclusion, it's not possible to group the song before the project is created, that is – in the original Import flow.

- I've noticed that when I re-fetched a previously loaded song, the transcription was invalidated, which in general is a good thing, but maybe it would be useful to have it cached, just like the videos are

- I've also noticed that lyrics are automatically broken into shorter lines, without the user knowledge. Maybe let's leave them without the automatic change, there already is a feature to show the warning and there is a split functionality.

- OK, So I import the song without grouping.

## Translations

- For some reason the first thing I see is "81 boundaries need timing. [Review unresolved timing]" – it doesn't belong to the Translations view, does it?

- I select Groq as the provider, then gpt-oss and start the translation. Seems to work smoothly, however prompts used here need a separate review.

- Clicking "Review drafts for xx lyrics" doesn't seem to do anything, maybe because it focuses something, but the browser doesn't scroll there.

- There are probably too many buttons related to translation review: "Revise" and "Dismiss" – many times, "Revise lyric…", "Revise this word". It's too complex, there should be a simple flow for revisions. And there is important revision missing – word breakdown. The translation process should also provide segmentation into words and any conflicts between the segmentation created in the import stage and provided in the translation result should be reconciled in this view. I'm not sure if it's possible now, will definitely have to test it further.

- Oh, ok... I've merged two characters ("Merge with next") and run a revision, and the segmentation changed this time, a chengyu was found. Which is good, but why not the first time?

- For some reason when there is a draft pending, English gloss has a blue border, but the Pinyin doesn't, even when it was actually filled along with the draft (some previously said that reading need a review). What is the meaning of the blue border? Would make sense for it to be what has changed in the draft compared to the previous revision.

- In the dictionary entry, for example for 沒日沒夜, there is a button "Fix spacing" which changes the Pinyin from "méi rì méi yè" to "méirìméiyè". But per my instructions, chengyu should be grouped as a single phrase, but Pinyin should be applied word-wise, and here the words are 沒, 日, 夜.

## Timing

- Play/pause with the spacebar work fine until some interactive element like a checkbox, button or a list is used, then pressing space activates this other control and play/pause no longer works. But it works with the media button after first played. But the key shortcut issue should be fixed anyway.

- "Edit song structure" could use a better name

- "Repeat" should probably say something like "Repeat occurence" and be somewhere near the "Lyrics" sidebar.

- It's a little problematic that even though a song was imported with timestamped lyrics, all occurences show a warning "Unassigned timing" and aren't visible on the timeline, because they lack the End time. So right now it's practically compulsory to use "Refine imported timing", but what if the original lyrics are quite good? I think that it might be a good idea to use the start of the next lyric as the end of the previous one. I also saw that when there is a longer break, in lrc files they provide a line like "-".

- For some reason, "Refine imported timing" resolved only less than a third of the occurences, which makes the above proposal even more important

- As a test, I've moved some of previously timed occurences and run "Refine..." one more time. They weren't fixed - I think they should? And the label of this button might be a little too specific? Or maybe that's OK, after all there are buttons in the right sidebar to reset the timing to the original, after selecting each specific occurrence. But the UX of this actions should be reconsidered probably.

- When working with occurences on the timeline it would be nice to see the lyrics, so they would probably fit better below the "Automatic timing" box.

## Miscellaneous

- When I went back to Import and tried to split a line into two, the Pinyin is now missing from resulting two lines and I'm not able to apply changes. I should be able to split the lines somehow, right?

- In the Import view there also is "Review unresolved timing" – it's not the right place IMO. It should be indicated in the top bar, with a "!" icon or something.

- `[/]` is the default way of marking groups of lyrics, but I would prefer a simple newline (which is also possible now, but when I created a group in timing, it was marked with a `[/]`).

- Other views to be reviewed later.
