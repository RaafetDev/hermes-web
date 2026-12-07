import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type {
  CreateProfileRequest,
  ProfileDescribeAutoRequest,
  ProfileDescribeAutoResponse,
  ProfileSetupCommandResponse,
  ProfileSoulResponse,
  ProfilesResponse,
  RenameProfileRequest,
  UpdateProfileDescriptionRequest,
  UpdateProfileModelRequest,
  UpdateProfileSoulRequest
} from "@hermes-web/shared/types";

export interface ProfileServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

function profilePath(name: string): string {
  if (!name.trim()) throw new TypeError("Profile name is required");
  return encodeURIComponent(name);
}

/** Management endpoints and request bodies copied from HermesApiService.kt. */
export class HermesProfileService {
  private readonly client: HermesHttpClient;

  constructor(options: ProfileServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  getProfiles(): Promise<ProfilesResponse> {
    return this.client.request("api/profiles");
  }

  createProfile(body: CreateProfileRequest): Promise<void> {
    return this.client.request("api/profiles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  getProfileSoul(name: string): Promise<ProfileSoulResponse> {
    return this.client.request(`api/profiles/${profilePath(name)}/soul`);
  }

  updateProfileSoul(name: string, body: UpdateProfileSoulRequest): Promise<void> {
    return this.client.request(`api/profiles/${profilePath(name)}/soul`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  updateProfileModel(name: string, body: UpdateProfileModelRequest): Promise<void> {
    return this.client.request(`api/profiles/${profilePath(name)}/model`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  updateProfileDescription(name: string, body: UpdateProfileDescriptionRequest): Promise<void> {
    return this.client.request(`api/profiles/${profilePath(name)}/description`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  renameProfile(name: string, body: RenameProfileRequest): Promise<void> {
    return this.client.request(`api/profiles/${profilePath(name)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  deleteProfile(name: string): Promise<void> {
    return this.client.request(`api/profiles/${profilePath(name)}`, { method: "DELETE" });
  }

  describeProfileAuto(name: string, body: ProfileDescribeAutoRequest): Promise<ProfileDescribeAutoResponse> {
    return this.client.request(`api/profiles/${profilePath(name)}/describe-auto`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  getProfileSetupCommand(name: string): Promise<ProfileSetupCommandResponse> {
    return this.client.request(`api/profiles/${profilePath(name)}/setup-command`);
  }
}
