import { describe, expect, it, vi } from "vitest";

import { jobBoardRouter } from "../../routers/job-board";

vi.mock("@forge/db/client", () => ({ db: {} }));
vi.mock("../../utils/profile-picture/storage", () => ({
  profilePictureStorageClient: {},
}));

describe("job board router contract", () => {
  it("exposes job, community, application and alert settings procedures", () => {
    expect(Object.keys(jobBoardRouter).sort()).toEqual(
      [
        "addAlertPreference",
        "listAlertPreferences",
        "listDigestSubscriptions",
        "removeAlertPreference",
        "setDigestSubscription",
        "updateAlertPreference",
        "getCompany",
        "getJob",
        "listCompanies",
        "listMyApplications",
        "listPeopleInProcess",
        "removeApplication",
        "saveApplication",
        "searchCompanies",
        "searchJobs",
        "updateApplication",
      ].sort(),
    );
  });
});
