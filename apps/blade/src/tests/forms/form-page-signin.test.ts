import { beforeEach, expect, it, vi } from "vitest";

import FormPage from "~/app/form/[slug]/page";

const { auth, getPermissions, getRespondentForm, redirect } = vi.hoisted(
  () => ({
    auth: vi.fn(),
    getPermissions: vi.fn(),
    getRespondentForm: vi.fn(),
    redirect: vi.fn((url: string) => {
      throw new Error(url);
    }),
  }),
);
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("~/server/auth", () => ({ auth }));
vi.mock("~/trpc/server", () => ({
  api: { forms: { getRespondentForm }, roles: { getPermissions } },
}));
vi.mock("~/app/_components/forms/generic-form-respondent", () => ({
  GenericFormRespondent: () => null,
}));
vi.mock("~/app/_components/forms/generic-form-response-form", () => ({
  GenericFormResponseForm: () => null,
}));
vi.mock("~/app/_components/member/member-signup-form", () => ({
  MemberSignupForm: () => null,
}));
vi.mock("~/app/_components/shared/authenticated-shell", () => ({
  AuthenticatedShell: () => null,
}));

beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue(null);
});

function openForm(slug: string, responseId?: string) {
  return FormPage({
    params: Promise.resolve({ slug }),
    searchParams: Promise.resolve({ responseId }),
  });
}

it.each([
  ["fall-banquet", undefined, "/form/fall-banquet"],
  [
    "spring-rsvp",
    "00000000-0000-4000-8000-000000000001",
    "/form/spring-rsvp?responseId=00000000-0000-4000-8000-000000000001",
  ],
])(
  "returns guests to %s after Discord sign-in",
  async (slug, responseId, destination) => {
    const signInURL = `/api/auth/signin?provider=discord&callbackURL=${encodeURIComponent(destination)}`;
    await expect(openForm(slug, responseId)).rejects.toThrow(signInURL);
    expect(redirect).toHaveBeenCalledWith(signInURL);
    expect(getPermissions).not.toHaveBeenCalled();
  },
);

it("opens the requested form response directly for signed-in members", async () => {
  auth.mockResolvedValue({ user: { id: "member" } });
  getPermissions.mockResolvedValue({});
  getRespondentForm.mockResolvedValue({
    definition: {
      title: "Banquet",
      description: "",
      instructions: [],
      questions: [],
    },
    form: {
      id: "form",
      name: "Banquet",
      responseMode: "single_locked",
      slugName: "fall-banquet",
    },
    respondentState: { status: "open" },
  });
  const responseId = "00000000-0000-4000-8000-000000000001";
  await openForm("fall-banquet", responseId);
  expect(getRespondentForm).toHaveBeenCalledWith({
    slugName: "fall-banquet",
    responseId,
  });
  expect(redirect).not.toHaveBeenCalled();
});
