export function PhoneLink({ phone }: { phone: string }) {
  return (
    <a className="app-link" href={`tel:${phone.replace(/[^\d+]/g, '')}`}>
      {phone}
    </a>
  );
}
