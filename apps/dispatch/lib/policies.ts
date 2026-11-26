// Kestrel's customer-facing policies, used by the agent's get_policy tool.
export const POLICIES = {
  claims:
    "Cargo claims: report visible damage on the proof of delivery at delivery. Concealed damage must be reported within 5 days of delivery. File a claim within 9 months at claims@kestrelfreight.example with the PRO number, photos of the damage, the commercial invoice showing the value, and a copy of the signed proof of delivery. Claims are acknowledged within 2 business days and decided within 30 days.",
  appointment_changes:
    "Delivery appointment changes are free when requested at least 24 hours before the current appointment. Changes inside 24 hours are made if the carrier can, and may carry a $150 redelivery fee. Ops confirms the new window with the consignee before it is final.",
  address_changes:
    "Changing the delivery address after pickup is a reconsignment. It needs a written request from the bill-to customer, carries a $95 reconsignment fee plus any added miles at the contract rate, and is only done after ops confirms the new rate with the customer in writing. The agent cannot change addresses.",
  temperature_alarms:
    "Reefer temperature alarms: the driver checks the unit and resets it, and ops requests a reefer download (a full temperature log) within 2 hours. The customer gets the download report. The consignee may inspect product at delivery and note any issue on the proof of delivery. Kestrel never tells a customer the product is fine before the download is reviewed.",
  quotes:
    "New quotes are handled by the sales team, who reply within 4 business hours. They need origin and destination ZIP codes, pallet count, weight, freight class or commodity, pickup date and any accessorials such as liftgate or inside delivery.",
  shipment_privacy:
    "Shipment details are only shared with contacts of the customer who booked the shipment. Requests from anyone else get a polite reply that we can't share details and that they should ask the shipper or consignee.",
} as const;
export type PolicyTopic = keyof typeof POLICIES;
