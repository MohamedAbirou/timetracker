import client from "./client";

export interface Company {
  id: number;
  crmCompanyId: number;
  name: string;
}

export async function getCompanies(): Promise<Company[]> {
  const { data } = await client.get<{ companies: Company[] }>("/companies");
  return data.companies;
}
