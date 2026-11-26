export const CONTACTS = {
  leasing: { team: "Leasing office", phone: "(555) 014-2200", when: "Mon to Fri 9 am to 6 pm, Sat 10 am to 4 pm" },
  maintenance: { team: "Maintenance", phone: "(555) 014-2290", when: "24/7 for emergencies" },
  accounts: { team: "Accounts", phone: "(555) 014-2210", when: "Mon to Fri 9 am to 6 pm" },
  owner_relations: { team: "Owner relations", phone: "(555) 014-2230", when: "Mon to Fri 9 am to 6 pm" },
} as const;
export type Route = keyof typeof CONTACTS;
