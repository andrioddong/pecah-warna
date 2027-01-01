// The `image` option of NotificationOptions (large preview image shown by
// supporting browsers, e.g. Android Chrome) is not yet in TypeScript's
// built-in DOM lib, so declare it here.
interface NotificationOptions {
  image?: string;
}
