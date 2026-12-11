# App Store website resources

Public pages provided by the website:

| App Store / app setting | URL |
| --- | --- |
| Privacy Policy URL | https://proovpulse.com/privacy |
| Support URL | https://proovpulse.com/support |
| Terms of Service | https://proovpulse.com/terms |
| Deletion instructions / privacy choices | https://proovpulse.com/delete-account |
| Marketing URL | https://proovpulse.com/ |

Support, privacy and deletion contact: **hello@proovpulse.com**, confirmed by the owner.
The pages identify the service as Proovpulse. The owner must confirm any legal
entity name, jurisdiction-specific disclosures and public address requirements
before the App Store submission. Do not invent incorporation, a postal address,
a guaranteed response deadline or unverified retention periods.

## Native app integration

Link Privacy and Terms before signup, and Privacy, Terms, Support and Delete
account in Settings. Make Support available without a working account.
Public web pages have no authentication requirement.

The website's deletion page honestly documents a manual email-request route. It
is NOT an implemented account-deletion API and is not proof the native app meets
Apple's account-deletion requirement. Before submission the native developer must
implement an easily found in-app initiation flow, account verification, clear
confirmation, a real backend processing path and status/error handling. Do not
label signing out, deleting one project, disabling a gallery or disconnecting a
provider as deleting the account. A link to a support email alone is insufficient
for ordinary app account-deletion compliance.

Deletion processing needs to address Supabase Auth, owner/workspace mappings,
profiles, jobs/public records, gallery config/index/version, feedback/activity,
R2 photos, relevant temporary grants, and local drafts/caches as applicable.
Prevent another account accessing data during and after deletion. Recover from
partial failures. Revoke Sign in with Apple credentials if used. Clearly separate
subscription cancellation from account deletion. No such full deletion workflow
is being claimed by these pages.

## App Privacy questionnaire

Audit the actual release binary, native SDKs and backend before answering.
Do not select 'Data Not Collected': account identifiers/email, uploaded photos,
project/business information and feedback are processed by the service.
Determine the exact Apple categories, purposes and identity linkage for contact
info, photos/user content, identifiers, usage/activity and diagnostics. Server
processing of IP addresses and logs must also be considered. Do not treat a
project view as a verified unique person or review-link click as a Google review.

The current website has no advertising SDK or cross-app ad tracking. This does
not prove the final native binary has none; inspect added analytics, crash,
authentication and payment SDKs, their data collection and privacy manifests.
Review camera/photos permission strings, selected-library access, draft file
storage, metadata handling, notification permissions and any background uploads.
Update the policy if native behavior differs from the documented service.

## Authentication, emails and vendors

Web authentication retains existing email-link, email/password and Google paths.
Native flow choices must match the shipped app. Native Apple sign-in, bearer-token
support and universal links require actual implementation/configuration; the
policy does not claim they are all finished. Email is delivered using Resend
through Supabase SMTP. The owner has configured branded signup, magic-link,
password-reset and password-changed templates in Supabase.

Before submission verify data regions, provider retention and contracts. Do not
promise all data stays in one country or that every backup is instantly erased.
Review future payment disclosures when subscriptions are implemented. Website
Terms are not automatically a custom App Store EULA; use Apple's applicable
standard license agreement or separately prepare a compliant custom EULA.

## Final checks

- Open all four URLs in a signed-out browser and on an iPhone.
- Confirm the support inbox receives messages and is monitored.
- Test privacy/terms links in native signup and Settings.
- Test the complete native deletion flow and backend cleanup.
- Confirm native screenshots/marketing accurately represent release features.
- Check App Privacy answers and policy against the actual build.
- Have the operator review and approve the published policy and terms.
- Keep these documents and App Store disclosures current after SDK/feature changes.

References:
- https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/
- https://developer.apple.com/support/offering-account-deletion-in-your-app/
- https://developer.apple.com/app-store/review/guidelines/
