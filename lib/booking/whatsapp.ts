export function buildWhatsAppReceiptUrl(params: {
  whatsappNumber: string;
  bookingReference: string;
  customerName: string;
  cabinName: string;
  checkIn: string;
  checkOut: string;
  depositLkr: number;
  instructions: string;
}): string {
  const stayLabel =
    params.checkIn === params.checkOut
      ? params.checkIn
      : `${params.checkIn} to ${params.checkOut}`;
  const text = [
    'Hello Caabana,',
    `Here is my bank deposit receipt for booking *${params.bookingReference}*.`,
    `Name: ${params.customerName}`,
    `Cabin: ${params.cabinName} (${stayLabel})`,
    `Deposit Amount: LKR ${params.depositLkr.toLocaleString('en-LK')}`,
    '',
    `Note: ${params.instructions}`,
  ].join('\n');
  return `https://wa.me/${params.whatsappNumber}?text=${encodeURIComponent(text)}`;
}
