# We can’t read what you send

*Passwork Bridge — privacy policy. The same text is on the site at `/privacy`, in ten languages; this file is the English source for the repository. A change to one is a change to the other (`web/test/privacy.test.tsx`).*

Bridge does not ask who you are, and our server cannot read what you share. This page says what the service and the apps do with data.

## Who is responsible

The controller is Passwork Europe S.L., Spain. For privacy questions write to support@passwork.pro. We have not appointed a data protection officer. Registered office: Carrer d’Aragó, 208, 2-5, 08011 Barcelona, Spain. Tax ID (NIF): B19399534.

## What we do not collect

There is no account, name, e-mail address, phone number or contact list. There are no advertising or analytics identifiers, and no advertising, analytics or tracking code in the apps or on the site.

If you write to us or report abuse, we receive your e-mail address and what you write, and use it only to answer and to handle the report.

## What happens to what you send

Text, files and chat messages are encrypted on your device with AES-256-GCM before they leave it. The key stays in the part of the link after the # sign, which browsers and apps never send to our server. With a six-letter code or Nearby, the key travels wrapped for the other device; comparing the four emoji on both screens is what stops anyone in between, our server included.

The server stores the encrypted data, its size and times, and hashes of access tokens. After the last allowed view nobody new can open a bridge; its encrypted data stays on the server until the bridge expires or its owner deletes it.

## What the server sees while you use it

These are the only details the server handles besides the ciphertext:

- The network address of your connection, used for rate limits and for Nearby, which finds devices on the same network. It is not part of what you send.
- The device label the page reports, such as “iPhone · Bridge app”, and an invented name in Nearby.
- If you allow notifications in the app: your device’s push token. It is kept together with the bridge until the bridge expires or is deleted, and for Nearby for the asleep time after you close the app. A notification says that something happened, never what.

## Who else receives data

We use no advertising or analytics services and sell no data. These parties receive some data to do their part. They may process it outside the European Economic Area, including in the United States, under the EU–US Data Privacy Framework or standard contractual clauses.

- Apple, if you allow notifications: Apple’s push service receives your device’s push token and the notice text, never the content of a bridge.
- Google, only if you press “Show map” or “Open in Google Maps”: your device then loads Google’s map, and Google receives the coordinates and your network address under Google’s own privacy policy.
- The providers that host our server and carry its traffic, on our behalf: they see your network address and the encrypted data, which they cannot read.

## Why we process it, and on what basis

We process the encrypted data, token hashes, push token, device label and network address to deliver the bridge you asked for (GDPR Art. 6(1)(b)). We also use the network address to limit requests and prevent abuse, which is our legitimate interest in keeping the service safe (Art. 6(1)(f)). Abuse reports and requests from authorities are handled to meet a legal obligation (Art. 6(1)(c)). We make no automated decisions about you and do no profiling.

## How long we keep it

Encrypted data, token hashes and push tokens are erased when the bridge expires (after 3 days at most) or when its owner deletes it. What a restart keeps depends on the storage engine: with MongoDB, bridges that have not expired remain; without it, a restart drops them. A network address is held in memory for the one-minute window in which requests are limited and while a device is connected; for Nearby it is held as a hash while the page is open, and for the Nearby asleep time after an app with notifications is closed. Our access logs contain no network address and no bridge identifier. We keep e-mails you send us only as long as needed to answer and to handle the matter.

The Nearby asleep time is stated in [the API reference](../api.md#nearby-devices-on-the-same-network).

## On your device

Bridge sets no cookies. It keeps in your browser’s or app’s own storage the list of links you made, the keys of the chats you open and your settings. This stays on your device, is needed for the service, and is removed when you clear site data or delete the app.

## Permissions in the apps

The camera is used only while the scan screen is open, to read a Bridge QR code; nothing is recorded or stored. Location is used only when you press the pin in a chat, and the place is encrypted like a message. Notifications are optional.

## Your own server

Bridge is open source (AGPL-3.0). If your company runs its own server and you point the app at it, that operator’s rules apply to that server, not this page.

## Children

Bridge is not aimed at children and does not knowingly process their data beyond the technical details described above, which are the same for everyone. We never ask anyone’s age or identity.

## Your rights

You may ask for access, correction, erasure, restriction or portability of data about you, and object to processing based on our legitimate interest, by writing to support@passwork.pro. Because Bridge has no accounts, we usually cannot tell which data is yours; the owner of a bridge can delete it at any time in the app. You may complain to the Spanish Data Protection Agency (aepd.es) or to the authority in your country.

## Contact

Write to support@passwork.pro. To report a weakness, see SECURITY.md in the repository. What Bridge may be used for is on the Responsible use page.

We post changes on this page and change the date. If a translation differs from the English text, the English text prevails.

*Last updated: December 16, 2026*
