STREAMPLAY FOOTER + LEGAL HTML PACK

- footer.html: responsive footer with legal links and a PWA install button.
- legal/*.html: starter legal-page HTML templates.
- Replace SUPPORT_EMAIL and all bracketed placeholders.
- Update route paths and social links to match your app; remove unused links.
- Legal templates are not legal advice and must match your actual data practices, payment status, licenses and applicable law.
- PWA install needs HTTPS and a valid web app manifest (name, start_url, display, 192px/512px icons). The custom prompt event is not supported in every browser; iOS generally uses Share > Add to Home Screen.
- In React/Vite, convert HTML attributes such as class to className, or use the project’s existing component/style conventions. Keep one shared install-prompt handler for header and footer buttons.
