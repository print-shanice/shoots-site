// Contact details. An empty href hides that row.
export const site = {
  name: 'shoots',
  description: 'photographs by shanice', // search results and link previews
  email: 'shaniceework@gmail.com', // empty renders a placeholder row
  links: [
    { label: 'instagram', value: '', href: '' }, // e.g. value '@handle', href 'https://www.instagram.com/handle'
    { label: 'github', value: 'print-shanice', href: 'https://github.com/print-shanice' },
  ],
  // Front page opening photo, '<trip slug>/<photo id>'. Shown only while that photo is public, and not on phones; '' for none.
  // focus: the point kept in view as the photo is cropped to the screen (object-position).
  cover: { photo: 'europe-2026/dsc7467', focus: '54% 68%' },
}
