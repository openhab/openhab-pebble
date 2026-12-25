#pragma once

#if defined(PBL_RECT)
#define ROUND_USAGE __attribute__((unused))
#elif defined(PBL_ROUND)
#define ROUND_USAGE
#endif
