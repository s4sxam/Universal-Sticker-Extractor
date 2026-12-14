export const guides = {
  export: {
    title: 'How to export a Telegram sticker pack',
    intro: 'Open a ZIP containing your sticker files. If you only have a pack link, follow these steps to make a ZIP using Telegram Desktop.',
    sections: [
      {
        title: 'Desktop',
        steps: [
          {
            title: 'Gather the stickers',
            text: 'Send each sticker you want to Saved Messages, or open a chat that already contains them. Telegram exports the stickers in that chat.',
          },
          {
            title: 'Export the chat',
            text: 'In Telegram Desktop, open the chat’s three-dot menu and choose Export chat history. Select Stickers, choose a destination and click Export.',
          },
          {
            title: 'Create a ZIP',
            text: 'Open the export folder and right-click the stickers folder. On Windows, choose Compress to ZIP file or Send to → Compressed (zipped) folder. On Mac, choose Compress.',
          },
          {
            title: 'Preview the pack',
            text: 'Drag the ZIP onto the extractor. Check the previews and select the stickers you want to keep.',
          },
        ],
        note: 'Zip only the stickers folder. The rest of the export can contain private messages and unrelated photos.',
      },
      {
        title: 'Android',
        steps: [
          {
            title: 'Get the files',
            text: 'If the stickers are still in a Telegram chat, follow the Desktop steps and copy the ZIP to your phone. If you have individual files, open Files by Google.',
          },
          {
            title: 'Bundle loose stickers',
            text: 'Select the files, tap More → Compress, enter a name such as Stickers and save the ZIP.',
          },
          {
            title: 'Open the ZIP',
            text: 'In the extractor, tap Choose ZIP file and browse to the folder where you saved it.',
          },
        ],
      },
      {
        title: 'iOS',
        steps: [
          {
            title: 'Save the files',
            text: 'For stickers in a chat, create the ZIP with Telegram Desktop and transfer it to your iPhone. Save it in Files. If you have loose stickers, put them in one folder.',
          },
          {
            title: 'Bundle loose stickers',
            text: 'In Files, touch and hold the folder, then tap Compress. The ZIP appears beside the folder.',
          },
          {
            title: 'Choose the archive',
            text: 'In the extractor, tap Choose ZIP file and select the ZIP in Files. Keep it zipped until you see the previews.',
          },
        ],
      },
    ],
  },
  instagram: {
    title: 'How to add Telegram stickers to Instagram Stories',
    intro: 'Start with one sticker you have permission to share. A PNG with a clear subject works well with Instagram’s Cutouts tool.',
    sections: [
      {
        title: 'Save a sticker to your phone',
        steps: [
          {
            title: 'Download one sticker',
            text: 'Open your ZIP in the extractor and tap a sticker to download it. The extractor converts WebP images to PNG and keeps transparent areas intact.',
          },
          {
            title: 'Find it in your gallery',
            text: 'On iPhone, open the image in Files and tap Share → Save Image. On Android, check Downloads in your gallery or move the image to Pictures.',
          },
        ],
        note: 'Used Download All? Unzip the download first. Tap the ZIP in Files on iPhone, or open it in Files by Google and tap Extract on Android.',
      },
      {
        title: 'Add it to your Story',
        steps: [
          {
            title: 'Start a Story',
            text: 'Open Instagram, create a Story and choose a background photo or video.',
          },
          {
            title: 'Make a cutout',
            text: 'Tap the sticker icon, choose Cutouts and pick the saved image. Check the outline and tap the subject yourself if Instagram selected the wrong area.',
          },
          {
            title: 'Place the sticker',
            text: 'Tap Use sticker. Drag it into position and pinch to resize. Preview the Story before you share it.',
          },
        ],
        note: 'If the image is missing, check that Instagram can access it in your photo permissions. Available sticker tools can vary by app version.',
      },
    ],
  },
}

export const references = {
  export: [
    { name: 'Telegram’s chat export guide', url: 'https://telegram.org/blog/export-and-more' },
    { name: 'Create a ZIP on Android', url: 'https://support.google.com/files/answer/15679548?hl=en' },
    { name: 'Create a ZIP on iPhone', url: 'https://support.apple.com/en-la/102532' },
  ],
  instagram: [
    { name: 'Instagram’s guide to Cutouts', url: 'https://about.fb.com/news/2024/05/new-stickers-in-instagram-stories/' },
    { name: 'Open a ZIP on Android', url: 'https://support.google.com/files/answer/9048509' },
    { name: 'Open a ZIP on iPhone', url: 'https://support.apple.com/en-la/102532' },
  ],
}
