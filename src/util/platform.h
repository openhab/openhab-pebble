#pragma once

#if defined(PBL_PLATFORM_APLITE)
#define IF_APLITE_ELSE(aplite, other) aplite
#else
#define IF_APLITE_ELSE(aplite, other) other
#endif
