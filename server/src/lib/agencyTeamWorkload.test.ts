import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifyUtilization,
  computeMemberWorkloads,
  formatTeamWorkloadCsv,
  normalizeTeamWorkloadState,
  suggestClientRebalances,
  validateClientAssignment,
  type TeamClientInput,
  type TeamMemberInput,
} from "./agencyTeamWorkload.js";

const MEMBERS: TeamMemberInput[] = [
  { userId: "u_alice", name: "Alice Sharma", email: "alice@agency.local", role: "ADMIN" },
  { userId: "u_bob", name: "Bob Verma", email: "bob@agency.local", role: "MANAGER" },
];

const CLIENTS: TeamClientInput[] = [
  {
    businessId: "b_1",
    name: "Indore Dental Hub",
    city: "Indore",
    groupName: "Healthcare",
    clientCode: "IDH-01",
    tier: "ENTERPRISE",
    status: "ACTIVE",
    monthlyRetainerPaise: 2_500_000,
  },
  {
    businessId: "b_2",
    name: "Spice Route Cafe",
    city: "Bhopal",
    groupName: "F&B",
    clientCode: "SRC-02",
    tier: "STANDARD",
    status: "ACTIVE",
    monthlyRetainerPaise: 1_200_000,
  },
  {
    businessId: "b_3",
    name: "Royal Auto Care",
    city: "Indore",
    groupName: "Auto",
    clientCode: "RAC-03",
    tier: "GROWTH",
    status: "ACTIVE",
    monthlyRetainerPaise: 1_500_000,
  },
];

describe("agencyTeamWorkload", () => {
  it("calculates per-member client slots, hours, retainer, and overload classification", () => {
    assert.equal(classifyUtilization(20), "UNDERUTILIZED");
    assert.equal(classifyUtilization(60), "BALANCED");
    assert.equal(classifyUtilization(90), "HIGH");
    assert.equal(classifyUtilization(125), "OVERLOADED");

    const state = normalizeTeamWorkloadState({
      capacities: {
        u_alice: { specialty: "ACCOUNT_MANAGER", maxClients: 1, maxHoursPerWeek: 10, isActive: true },
        u_bob: { specialty: "LOCAL_SEO", maxClients: 5, maxHoursPerWeek: 40, isActive: true },
      },
      assignments: [
        { businessId: "b_1", assigneeUserId: "u_alice", backupUserId: "u_bob", priority: "VIP", estimatedHoursPerWeek: 6 },
        { businessId: "b_2", assigneeUserId: "u_alice", priority: "STANDARD", estimatedHoursPerWeek: 3 },
      ],
    });

    const { workloads, summary, unassignedClients } = computeMemberWorkloads(MEMBERS, CLIENTS, state);
    const alice = workloads.find((w) => w.userId === "u_alice")!;
    const bob = workloads.find((w) => w.userId === "u_bob")!;

    assert.equal(alice.assignedClientsCount, 2);
    assert.equal(alice.estimatedHoursUsed, 9);
    assert.equal(alice.retainerManagedPaise, 3_700_000);
    assert.equal(alice.status, "OVERLOADED");
    assert.equal(bob.backupClientsCount, 1);
    assert.equal(bob.status, "UNDERUTILIZED");
    assert.equal(summary.unassignedClientsCount, 1);
    assert.equal(summary.overloadedCount, 1);
    assert.equal(unassignedClients[0].businessId, "b_3");
  });

  it("suggests least-loaded assignments for unassigned clients and relieves overloaded members", () => {
    const state = normalizeTeamWorkloadState({
      capacities: {
        u_alice: { specialty: "ACCOUNT_MANAGER", maxClients: 1, maxHoursPerWeek: 20, isActive: true },
        u_bob: { specialty: "LOCAL_SEO", maxClients: 5, maxHoursPerWeek: 40, isActive: true },
      },
      assignments: [
        { businessId: "b_1", assigneeUserId: "u_alice", priority: "VIP", estimatedHoursPerWeek: 6 },
        { businessId: "b_2", assigneeUserId: "u_alice", priority: "STANDARD", estimatedHoursPerWeek: 3 },
      ],
    });

    const { workloads, unassignedClients } = computeMemberWorkloads(MEMBERS, CLIENTS, state);
    const suggestions = suggestClientRebalances(workloads, unassignedClients);

    const unassignedFix = suggestions.find((s) => s.businessId === "b_3");
    assert.ok(unassignedFix);
    assert.equal(unassignedFix.reason, "UNASSIGNED");
    assert.equal(unassignedFix.toUserId, "u_bob");

    const overloadFix = suggestions.find((s) => s.reason === "OVERLOAD_RELIEF");
    assert.ok(overloadFix);
    assert.equal(overloadFix.businessId, "b_2");
    assert.equal(overloadFix.fromUserId, "u_alice");
    assert.equal(overloadFix.toUserId, "u_bob");
  });

  it("validates tenant isolation, member existence, and distinct backup assignee", () => {
    const validMembers = new Set(["u_alice", "u_bob"]);
    const accessibleBiz = new Set(["b_1", "b_2"]);

    const crossTenant = validateClientAssignment(
      { businessId: "b_forbidden", assigneeUserId: "u_alice" },
      validMembers,
      accessibleBiz,
    );
    assert.equal(crossTenant.valid, false);
    assert.equal(crossTenant.code, "TENANT_FORBIDDEN");

    const sameBackup = validateClientAssignment(
      { businessId: "b_1", assigneeUserId: "u_alice", backupUserId: "u_alice" },
      validMembers,
      accessibleBiz,
    );
    assert.equal(sameBackup.valid, false);
    assert.equal(sameBackup.code, "INVALID_INPUT");

    const ok = validateClientAssignment(
      { businessId: "b_1", assigneeUserId: "u_alice", backupUserId: "u_bob", estimatedHoursPerWeek: 4 },
      validMembers,
      accessibleBiz,
    );
    assert.equal(ok.valid, true);
  });

  it("exports OWASP formula-safe CSV with escaped quotes and dangerous prefixes neutralized", () => {
    const nastyClients: TeamClientInput[] = [
      {
        businessId: "b_x",
        name: '=HYPERLINK("evil") "Cafe", HQ',
        city: "Indore",
        groupName: "+North",
        clientCode: "X-1",
        tier: "STANDARD",
        status: "ACTIVE",
        monthlyRetainerPaise: 1_000_000,
      },
    ];
    const state = normalizeTeamWorkloadState({
      assignments: [{ businessId: "b_x", assigneeUserId: "u_alice", priority: "HIGH", estimatedHoursPerWeek: 4 }],
    });
    const { workloads } = computeMemberWorkloads(MEMBERS, nastyClients, state);
    const csv = formatTeamWorkloadCsv(workloads, nastyClients, state.assignments);

    assert.match(csv, /"'=HYPERLINK\(""evil""\) ""Cafe"", HQ"/);
    assert.match(csv, /'\+North/);
    assert.match(csv, /Alice Sharma/);
  });
});
