import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, MessageCircle, Smartphone } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Button, Spinner } from "../../components/ui";
import { api } from "../../lib/api";
import { prettyPhone, rupees, upiLink } from "../../lib/format";

interface PayData {
  name: string;
  balance: number;
  business: { name: string; phone: string; upiId: string | null; brandColor: string };
}

export function PublicPayPage() {
  const { publicId } = useParams();
  const { data, isLoading, error } = useQuery({ queryKey: ["pay", publicId], queryFn: () => api<PayData>(`/public/pay/${publicId}`), retry: false });
  const [qr, setQr] = useState("");
  const link = data?.business.upiId ? upiLink(data.business.upiId, data.business.name, data.balance, `Payment from ${data.name}`) : null;

  useEffect(() => {
    if (link) QRCode.toDataURL(link, { width: 420, margin: 1 }).then(setQr);
  }, [link]);

  if (isLoading) return <Spinner className="min-h-screen" />;
  if (error || !data) return <p className="flex min-h-screen items-center justify-center text-slate-500">Link not valid</p>;
  const b = data.business;

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm overflow-hidden rounded-3xl bg-white shadow-xl">
        <div className="p-6 text-center text-white" style={{ background: b.brandColor }}>
          <p className="text-sm text-white/80">Payment to</p>
          <h1 className="text-xl font-bold">{b.name}</h1>
        </div>
        <div className="p-6 text-center">
          {data.balance <= 0 ? (
            <>
              <CheckCircle2 className="mx-auto size-14 text-emerald-500" />
              <p className="mt-3 text-lg font-semibold">No dues, {data.name} ji! 🙏</p>
              <p className="text-sm text-slate-500">Your account is fully settled.</p>
            </>
          ) : (
            <>
              <p className="text-sm text-slate-500">Namaste {data.name} ji, amount due</p>
              <p className="mt-1 text-4xl font-extrabold">{rupees(data.balance)}</p>
              {link ? (
                <>
                  {qr && <img src={qr} alt="UPI QR code" className="mx-auto mt-5 w-52 rounded-xl border border-slate-100 p-2" />}
                  <p className="mt-2 text-xs text-slate-500">Scan with any UPI app · {b.upiId}</p>
                  <a href={link} className="mt-5 block">
                    <Button size="lg" variant="success" className="w-full">
                      <Smartphone className="size-5" /> Pay with UPI app
                    </Button>
                  </a>
                  <p className="mt-2 text-[11px] text-slate-400">Opens GPay, PhonePe, Paytm or BHIM on your phone</p>
                </>
              ) : (
                <p className="mt-4 text-sm text-slate-500">Please pay at the shop or contact {prettyPhone(b.phone)}.</p>
              )}
            </>
          )}
          <a href={`https://wa.me/${b.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Namaste, maine ${rupees(data.balance)} ka payment kar diya hai.`)}`} target="_blank" rel="noreferrer" className="mt-3 block">
            <Button variant="secondary" className="w-full">
              <MessageCircle className="size-4" /> Tell shop I've paid
            </Button>
          </a>
        </div>
        <p className="pb-4 text-center text-[10px] text-slate-400">Secured by Depioro · UPI payments go directly to the shop</p>
      </div>
    </div>
  );
}
