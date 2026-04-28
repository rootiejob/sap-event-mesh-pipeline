export function samplePayload() {
  return {
    systemId: "CUST-PRD-001",
    customerName: "Acme Corp",
    s4Version: "2023",
    scannedAt: "2025-11-01T10:00:00Z",
    scopeItems: [
      { code: "J45", name: "Procurement of Direct Materials", isActive: true, customFields: 4 },
      { code: "BD9", name: "Sell from Stock", isActive: true, customFields: 0 },
      { code: "2TX", name: "Central Procurement", isActive: false, customFields: 12 }
    ]
  };
}

export function invalidPayload() {
  // Intentionally wrong shape/types to prove CPI validation + DLQ routing.
  return {
    systemId: 123,
    scannedAt: "not-a-timestamp",
    scopeItems: "oops"
  };
}

