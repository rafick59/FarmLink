import { Avatar, type SxProps, type Theme } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { fetchAvatar } from "../api/profileApi";
import { initials } from "./initials";

type Props = {
  user: { full_name?: string; avatar_url?: string | null } | null | undefined;
  size: number;
  sx?: SxProps<Theme>;
};

/** The account's photo when it has one, its initials otherwise (and while the photo loads). */
export function UserAvatar({ user, size, sx }: Props) {
  const url = user?.avatar_url ?? null;
  // The address changes with the photo: one fetch per photo, kept for the session.
  const photo = useQuery({
    queryKey: ["avatar", url],
    queryFn: () => fetchAvatar(url as string),
    enabled: Boolean(url),
    staleTime: Infinity,
    retry: false,
  });
  const [source, setSource] = useState<string | undefined>();
  useEffect(() => {
    if (!url || !photo.data) {
      setSource(undefined);
      return;
    }
    const objectUrl = URL.createObjectURL(photo.data);
    setSource(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [url, photo.data]);

  return (
    <Avatar
      src={source}
      alt={user?.full_name ?? ""}
      sx={[{ width: size, height: size, fontWeight: 800, fontSize: Math.round(size * 0.4) }, ...(Array.isArray(sx) ? sx : [sx])]}
    >
      {initials(user?.full_name)}
    </Avatar>
  );
}
