class FarmPulseError(Exception):
    """Base domain exception for FarmPulse."""


class PermissionDenied(FarmPulseError):
    """Raised when a user is not allowed to perform a domain action."""


class ResourceNotFound(FarmPulseError):
    """Raised when a domain resource does not exist."""


class Conflict(FarmPulseError):
    """Raised when a request clashes with the current state (already done, already exists)."""


class UnsupportedFile(FarmPulseError):
    """Raised when an uploaded file is not of an accepted type, or is damaged."""


class FileTooLarge(FarmPulseError):
    """Raised when an uploaded file exceeds the configured size."""


class ServiceUnavailable(FarmPulseError):
    """Raised when another farm service (cameras…) is needed and does not answer."""


class SpatialRuleViolation(FarmPulseError):
    """Raised when PostGIS or topology rules reject a requested change."""
